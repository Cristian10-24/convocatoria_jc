// Seguimiento propio del formulario (insc_seguimiento) y embudo del panel. MongoDB en memoria; Meta simulado.
// Cubre: origen y forma de /api/seguimiento, un documento por sesión con $addToSet/$max/$inc, sin datos personales,
// la inscripción marca la sesión como finalizada y guarda utm_id, la API de conversiones respeta la categoría
// «Publicidad», el embudo cuenta por paso con alcance por país, y el banner guarda la elección por categorías.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { usarNotificador } from "@/shared/notificaciones/notificador";
import { POST as seguimiento } from "@/app/api/seguimiento/route";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { COL_SEGUIMIENTO, dispositivoDe } from "@/modules/inscripcion/seguimiento/repository";
import { embudo } from "@/modules/inscripcion/panel/embudo";
import { aplicarConsentimiento } from "@/shared/medicion/consentimiento";
import { VERSION_AVISO } from "@/shared/medicion/cookies";
import { CLAVE_CONSENTIMIENTO } from "@/shared/medicion/eventos";
import { cedulaUy, inscripcionUy } from "./inscripcion-datos";

const env = process.env as Record<string, string | undefined>;
let mongo: MongoMemoryServer;
let ip = 1;
let cedula = 6_300_000;

function evento(cuerpo: Record<string, unknown>, headers: Record<string, string> = {}) {
  return seguimiento(
    new Request("http://localhost/api/seguimiento", {
      method: "POST",
      body: JSON.stringify(cuerpo),
      headers: { host: "localhost", origin: "http://localhost", "content-type": "text/plain;charset=UTF-8", "user-agent": "Mozilla/5.0 (Linux; Android 13) Mobile", "x-real-ip": `10.66.0.${ip++ % 250}`, ...headers },
    }),
  );
}
const sesionDoc = async (id: string) => (await getDb()).collection(COL_SEGUIMIENTO).findOne({ _id: id as never });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_seguimiento", CONVOCATORIA_ID: "jc-2027", NODE_ENV: "test", RATE_LIMIT_INSCRIPCION: "60" });
  env.CONVOCATORIA_CONFIG = JSON.stringify({ uy: { estado: "abierta" } });
  delete env.TURNSTILE_SECRET_KEY;
  usarNotificador({ activo: false, enviar: async () => ({ ok: false, desactivado: true, error: "off" }) });
  reiniciarEntorno();
});

afterEach(async () => {
  await esperarSegundoPlano();
  vi.unstubAllGlobals();
  delete env.META_CAPI_TOKEN;
  reiniciarEntorno();
});

afterAll(async () => {
  usarNotificador(undefined);
  await cerrarDb();
  await mongo?.stop();
});

describe("POST /api/seguimiento", () => {
  it("rechaza otro origen y cuerpos mal formados", async () => {
    expect((await evento({ sesion: randomUUID(), pais: "uy", evento: "abierto" }, { origin: "https://otro.sitio" })).status).toBe(403);
    expect((await evento({ sesion: "no-es-uuid", pais: "uy", evento: "abierto" })).status).toBe(400);
    expect((await evento({ sesion: randomUUID(), pais: "uy", evento: "inventado" })).status).toBe(400);
    expect((await evento({ sesion: randomUUID(), pais: "uy", evento: "error_validacion", paso: "personales", campos: ["correo.$inc"] })).status).toBe(400);
  });

  it("acepta sendBeacon sin Origin si el navegador marca same-origin", async () => {
    const r = await seguimiento(new Request("http://localhost/api/seguimiento", {
      method: "POST", body: JSON.stringify({ sesion: randomUUID(), pais: "uy", evento: "abierto" }),
      headers: { host: "localhost", "sec-fetch-site": "same-origin", "x-real-ip": "10.66.9.9" },
    }));
    expect(r.status).toBe(204);
  });

  it("un documento por sesión: pasos sin repetir, paso máximo, retrocesos y errores por campo", async () => {
    const sesion = randomUUID();
    const origen = { utm_source: "meta", utm_campaign: "uy-dic", utm_id: "123", ubicacion: "hero_slide_1", origen: "landing_pais" };
    for (const c of [
      { evento: "abierto", origen },
      { evento: "paso_visto", paso: "ubicacion", numero: 1 },
      { evento: "paso_completado", paso: "ubicacion", numero: 1, sede: "paysandu" },
      { evento: "paso_visto", paso: "personales", numero: 2 },
      { evento: "error_validacion", paso: "personales", campos: ["correo", "whatsapp"] },
      { evento: "error_validacion", paso: "personales", campos: ["correo"] },
      { evento: "paso_anterior", paso: "personales", numero: 2 },
      { evento: "paso_visto", paso: "ubicacion", numero: 1 },
      // Datos que no son del contrato: se descartan.
      { evento: "paso_visto", paso: "personales", numero: 2, nombres: "María", correo: "maria@gmail.com" },
    ]) expect((await evento({ sesion, pais: "uy", ...c })).status).toBe(204);
    const d = await sesionDoc(sesion);
    expect(d).toMatchObject({
      pais: "uy", convocatoria: "jc-2027", dispositivo: "movil", sede: "paysandu", pasoMax: 2, retrocesos: 1,
      utm: { source: "meta", campaign: "uy-dic", id: "123" }, ubicacion: "hero_slide_1", origen: "landing_pais",
      errores: { personales: { correo: 2, whatsapp: 1 } },
    });
    expect(d!.pasosVistos).toEqual(["ubicacion", "personales"]);
    expect(d!.pasosCompletados).toEqual(["ubicacion"]);
    const texto = JSON.stringify(d);
    for (const dato of ["María", "maria@gmail.com", "10.66."]) expect(texto).not.toContain(dato);
  });

  it("el dispositivo sale del navegador sin guardarlo", () => {
    expect(dispositivoDe("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile")).toBe("movil");
    expect(dispositivoDe("Mozilla/5.0 (iPad; CPU OS 17_0)")).toBe("tableta");
    expect(dispositivoDe("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("escritorio");
  });
});

describe("inscripción y seguimiento", () => {
  async function enviar(extra: Record<string, unknown> = {}) {
    const res = await inscribir(new Request("http://localhost/api/inscripciones", {
      method: "POST",
      body: JSON.stringify({ pais: "uy", datos: inscripcionUy({ documento: cedulaUy(cedula++) }), sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia: randomUUID(), ...extra }),
      headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", "user-agent": "UA", "x-real-ip": `10.67.0.${ip++ % 250}` },
    }));
    await esperarSegundoPlano();
    return { status: res.status, cuerpo: (await res.json()) as { radicado?: string } };
  }

  it("al guardar la inscripción la sesión queda finalizada y la inscripción guarda utm_id y la ubicación", async () => {
    const sesion = randomUUID();
    await evento({ sesion, pais: "uy", evento: "abierto" });
    const r = await enviar({ sesion, origen: { utm_campaign: "uy-dic", utm_id: "777", ubicacion: "inscribirme_hero" } });
    expect(r.status).toBe(201);
    expect(await sesionDoc(sesion)).toMatchObject({ finalizada: true, enviada: true });
    const doc = await (await getDb()).collection("insc_inscripciones").findOne({ radicado: r.cuerpo.radicado });
    expect(doc!.origen).toMatchObject({ utm_campaign: "uy-dic", utm_id: "777", ubicacion: "inscribirme_hero" });
  });

  it("la API de conversiones de Meta respeta la categoría Publicidad", async () => {
    env.META_CAPI_TOKEN = "token-de-prueba";
    reiniciarEntorno();
    const llamadas: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      llamadas.push(url);
      return new Response("{}", { status: 200 });
    });
    expect((await enviar({ consentimiento: { analitica: true, publicidad: false } })).status).toBe(201);
    expect(llamadas).toHaveLength(0);
    expect((await enviar({ consentimiento: { analitica: false, publicidad: true } })).status).toBe(201);
    expect(llamadas).toHaveLength(1);
  });
});

describe("embudo del panel", () => {
  it("cuenta abiertas, iniciadas, finalizadas y abandono por paso, con el alcance por país", async () => {
    const col = (await getDb()).collection(COL_SEGUIMIENTO);
    const base = { convocatoria: "jc-2027", creadoEn: new Date(), actualizadoEn: new Date(), dispositivo: "movil", utm: { campaign: "embudo-prueba" } };
    await col.insertMany([
      { _id: "e1" as never, ...base, pais: "uy", pasosVistos: ["ubicacion", "personales"], pasosCompletados: ["ubicacion"], errores: { personales: { correo: 3 } } },
      { _id: "e2" as never, ...base, pais: "uy", pasosVistos: ["ubicacion", "personales"], pasosCompletados: ["ubicacion", "personales"], finalizada: true },
      { _id: "e3" as never, ...base, pais: "uy", pasosVistos: ["ubicacion"] },
      { _id: "e4" as never, ...base, pais: "col", pasosVistos: ["ubicacion"], pasosCompletados: ["ubicacion"] },
    ]);
    const e = await embudo({ paises: ["uy"], verSensibles: false }, { campana: "embudo-prueba" });
    expect(e).toMatchObject({ abrieron: 3, iniciadas: 2, finalizadas: 1, incompletas: 1, conversion: 33.3 });
    expect(e.pasos.slice(0, 2)).toEqual([
      { id: "ubicacion", nombre: "Ciudad", llegaron: 3, completaron: 2, abandono: 33.3 },
      { id: "personales", nombre: "Datos personales", llegaron: 2, completaron: 1, abandono: 50 },
    ]);
    expect(e.errores[0]).toMatchObject({ paso: "personales", campo: "correo", veces: 3 });
    // Un coordinador de Uruguay que pida Colombia no ve nada.
    expect((await embudo({ paises: ["uy"], verSensibles: false }, { pais: "col", campana: "embudo-prueba" })).abrieron).toBe(0);
  });

  it("filtro por sede: cuenta las sesiones con esa sede; las que no eligieron ciudad solo cuentan en «Todas»", async () => {
    const col = (await getDb()).collection(COL_SEGUIMIENTO);
    const base = { convocatoria: "jc-2027", pais: "uy", creadoEn: new Date(), actualizadoEn: new Date(), dispositivo: "movil", utm: { campaign: "sedes-prueba" } };
    await col.insertMany([
      { _id: "s1" as never, ...base, sede: "paysandu", pasosVistos: ["ubicacion", "personales", "perfil"], pasosCompletados: ["ubicacion"] },
      { _id: "s2" as never, ...base, sede: "paysandu", pasosVistos: ["ubicacion", "personales"], pasosCompletados: ["ubicacion", "personales"], finalizada: true },
      { _id: "s3" as never, ...base, sede: "colonia", pasosVistos: ["ubicacion", "personales"], pasosCompletados: ["ubicacion"] },
      { _id: "s4" as never, ...base, pasosVistos: ["ubicacion"] }, // todavía sin ciudad: sin sede
    ]);
    const uy = { paises: ["uy" as const], verSensibles: false };
    expect((await embudo(uy, { campana: "sedes-prueba" })).abrieron).toBe(4);
    expect(await embudo(uy, { campana: "sedes-prueba", sede: "paysandu" })).toMatchObject({ abrieron: 2, iniciadas: 2, finalizadas: 1 });
    expect(await embudo(uy, { campana: "sedes-prueba", sede: "colonia" })).toMatchObject({ abrieron: 1, iniciadas: 1, finalizadas: 0 });
    // Nombres de paso de Uruguay (voseo).
    expect((await embudo(uy, { campana: "sedes-prueba" })).pasos.find((p) => p.id === "perfil")?.nombre).toBe("Sobre vos");
  });

  it("el evento guarda la sede de la ciudad elegida; una sede que no es del país no se guarda", async () => {
    const sesion = randomUUID();
    expect((await evento({ sesion, pais: "uy", evento: "paso_visto", paso: "ubicacion", numero: 1 })).status).toBe(204);
    expect((await sesionDoc(sesion))?.sede).toBeUndefined();
    expect((await evento({ sesion, pais: "uy", evento: "paso_completado", paso: "ubicacion", numero: 1, sede: "colonia" })).status).toBe(204);
    expect((await sesionDoc(sesion))?.sede).toBe("colonia");
    const otra = randomUUID();
    expect((await evento({ sesion: otra, pais: "uy", evento: "paso_completado", paso: "ubicacion", numero: 1, sede: "bogota" })).status).toBe(204);
    expect((await sesionDoc(otra))?.sede).toBeUndefined();
  });
});

describe("banner por categorías", () => {
  it("guarda la elección 6 meses y actualiza Consent Mode por categoría", () => {
    const guardado = new Map<string, string>();
    const almacen = { setItem: (k: string, v: string) => void guardado.set(k, v) };
    const llamadas: unknown[][] = [];
    const w = { gtag: (...a: unknown[]) => llamadas.push(a) };
    aplicarConsentimiento({ analitica: true, publicidad: false }, w, { almacen, ahora: 1000 });
    expect(llamadas[0]).toEqual(["consent", "update", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]);
    expect(JSON.parse(guardado.get(CLAVE_CONSENTIMIENTO)!)).toEqual({ a: true, p: false, t: 1000, v: VERSION_AVISO });
  });
});
