// Control de países desde el panel: fechas en la hora de cada país, cierre al segundo, prórroga, permisos, conflictos y
// qué pasa cuando la base no responde.
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { aLocal, erroresDe, esLocal, faseDe, limite, limiteALocal, normalizar, type Programacion } from "@/shared/config/calendario";
import { leerConfigEntorno, plazoConvocatoria, programacionDe } from "@/shared/config/convocatoria";
import { reiniciarEntorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { COL_PAISES, configDePaginas, configVigente } from "@/shared/convocatoria/almacen";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { PATCH } from "@/app/api/admin/paises/[pais]/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as avisar } from "@/app/api/avisos/route";
import { GET as estado } from "@/app/api/convocatoria/estado/route";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { POST as plazo } from "@/app/api/inscripciones/plazo/route";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import Landing from "@/modules/convocatoria/components/Landing";
import LandingUy2027 from "@/modules/convocatoria/uy2027/LandingUy2027";
import PaginaInscripcion, { PaginaPaises } from "@/modules/inscripcion/components/PaginaInscripcion";
import { movimientosDe } from "@/modules/paises/historial";
import { cambiarPais, vistaPaises } from "@/modules/paises/service";
import { cedulaUy, inscripcionUy } from "./inscripcion-datos";

const env = process.env as Record<string, string | undefined>;
const CLAVE = "Temporal-de-prueba-1";
const ANA = { id: "a".repeat(24), nombre: "Ana Prueba" };
const UY = (local: string) => Date.parse(`${local}-03:00`);
const HORA = 3_600_000;
const FECHAS = { abre: "2027-01-15T08:00", cierra: "2027-02-15T23:59", prorroga: "2027-02-16T06:00" };
const PROGRAMADA: Programacion = { modo: "programada", ...FECHAS };
/** 11:59 p. m. del 15 incluye ese minuto: cierra a la medianoche de Uruguay. */
const CIERRE = UY("2027-02-16T00:00:00");
const FIN = UY("2027-02-16T06:00:00");

let mongo: MongoMemoryServer;
let n = 1;
const ahoraEs = (ms: number) => vi.setSystemTime(ms);
function peticion(ruta: string, cuerpo: unknown, { metodo = "POST", cookie, origin = "http://localhost" }: { metodo?: string; cookie?: string; origin?: string } = {}) {
  return new Request(`http://localhost${ruta}`, {
    method: metodo, body: JSON.stringify(cuerpo),
    headers: { host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.60.${Math.floor(n / 250)}.${n++ % 250}`, ...(cookie ? { cookie } : {}) },
  });
}
async function enviar(sobre: Record<string, unknown> = {}) {
  const res = await inscribir(peticion("/api/inscripciones", { pais: "uy", datos: inscripcionUy({ documento: cedulaUy(4_200_000 + n), correo: `pais${n}@gmail.com` }), idempotencia: randomUUID(), ...sobre }));
  return { status: res.status, error: ((await res.json()) as { error?: string }).error };
}
const consultar = async (cuerpo: Record<string, unknown>) => (await plazo(peticion("/api/inscripciones/plazo", cuerpo))).json() as Promise<{ fase: string; pase?: string; hasta?: string }>;
const paises = async () => (await getDb()).collection<{ _id: string; version: number; programacion: Programacion; historial: unknown[] }>(COL_PAISES);
/** Guarda un país como si alguien lo hubiera dejado así, sin pasar por el panel. */
async function dejar(pais: PaisSlug, programacion: unknown) {
  await (await paises()).replaceOne({ _id: `jc-2027:${pais}` }, { convocatoria: "jc-2027", pais, version: 1, programacion, historial: [] } as never, { upsert: true });
}
async function sesionDe(rol: "admin" | "coordinador" | "lector") {
  const correo = `persona.${n++}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `persona.paises${n}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  const res = await login(peticion("/api/auth/login", { usuario: correo, clave: CLAVE }));
  return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
}
async function cambiar(pais: string, cuerpo: unknown, cookie?: string, origin?: string) {
  const res = await PATCH(peticion(`/api/admin/paises/${pais}`, cuerpo, { metodo: "PATCH", cookie, origin }), { params: Promise.resolve({ pais }) });
  return { status: res.status, cuerpo: (await res.json()) as Record<string, never> };
}
const textoDe = (nodo: React.ReactNode) => renderToStaticMarkup(nodo).replace(/<style[^>]*>.*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { NODE_ENV: "test", MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_paises", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "secreto-de-prueba-de-al-menos-treinta-y-dos-caracteres" });
  delete env.TURNSTILE_SECRET_KEY;
});
beforeEach(async () => {
  env.CONVOCATORIA_CONFIG = '{"uy":{"estado":"abierta"}}';
  reiniciarEntorno();
  await (await paises()).deleteMany({});
  vi.useFakeTimers({ toFake: ["Date"] });
  ahoraEs(UY("2027-01-10T12:00:00"));
});
afterEach(async () => {
  await esperarSegundoPlano();
  vi.useRealTimers();
});
afterAll(async () => {
  await cerrarDb();
  await mongo?.stop();
});

describe("fechas y fases", () => {
  it("cada país usa su propia hora: a la misma hora escrita, Uruguay va dos horas antes", () => {
    expect(new Date(limite("2027-02-15T23:59", "uy")).toISOString()).toBe("2027-02-16T03:00:00.000Z");
    for (const p of ["col", "ecu", "pan"] as const) expect(new Date(limite("2027-02-15T23:59", p)).toISOString()).toBe("2027-02-16T05:00:00.000Z");
    expect(limiteALocal(CIERRE, "uy")).toBe("2027-02-15T23:59");
    expect(aLocal(FIN, "col")).toBe("2027-02-16T04:00");
  });

  it("programada, abierta, prórroga y cerrada cambian solas en el segundo exacto", () => {
    const abre = UY("2027-01-15T08:00:00");
    const fase = (ms: number) => faseDe(PROGRAMADA, "uy", ms);
    expect([fase(abre - 1), fase(abre), fase(CIERRE - 1), fase(CIERRE), fase(FIN - 1), fase(FIN)]).toEqual(["programada", "abierta", "abierta", "prorroga", "prorroga", "cerrada"]);
    for (const modo of ["pronto", "pausada", "cerrada"] as const) expect(faseDe({ ...PROGRAMADA, modo }, "uy", CIERRE)).toBe(modo);
    expect(faseDe({ modo: "programada" }, "uy", FIN)).toBe("programada");
  });

  it("descarta fechas que no existen", () => {
    expect(esLocal("2027-02-28T10:00")).toBe(true);
    for (const v of ["2027-02-30T10:00", "2027-02-10T25:00", "2027-02-10", "", "15/01/2027"]) expect(esLocal(v), v).toBe(false);
  });

  it("avisa de las fechas que no tienen sentido", () => {
    const ahora = UY("2027-01-10T12:00:00");
    const e = (p: Programacion, t = ahora) => Object.keys(erroresDe(p, "uy", t));
    expect(e(PROGRAMADA)).toEqual([]);
    expect(e({ modo: "programada" })).toEqual(["abre"]);
    expect(e({ modo: "programada", abre: "2027-01-10T11:00" })).toEqual(["abre"]);
    expect(e({ ...PROGRAMADA, cierra: "2027-01-10T23:59" })).toEqual(["cierra"]);
    expect(e({ modo: "abierta", cierra: "2027-01-09T23:59" })).toEqual(["cierra"]);
    expect(e({ modo: "abierta", prorroga: FECHAS.prorroga })).toEqual(["prorroga"]);
    expect(e({ ...PROGRAMADA, prorroga: "2027-02-15T20:00" })).toEqual(["prorroga"]);
    // Durante la prórroga se puede alargar su límite aunque el cierre ya haya pasado.
    expect(e({ modo: "abierta", ...FECHAS, prorroga: "2027-02-16T09:00" }, CIERRE + HORA)).toEqual([]);
  });

  it("abrir ya pone la apertura en este momento; cerrar a mano pone el cierre y quita la prórroga", () => {
    const ahora = UY("2027-01-10T12:00:30");
    expect(normalizar({ ...PROGRAMADA, modo: "abierta" }, PROGRAMADA, "uy", ahora)).toEqual({ modo: "abierta", ...FECHAS, abre: "2027-01-10T12:00" });
    const abierta: Programacion = { modo: "abierta", ...FECHAS, abre: "2027-01-02T08:00" };
    expect(normalizar({ ...abierta, modo: "cerrada" }, abierta, "uy", ahora)).toEqual({ modo: "cerrada", abre: "2027-01-02T08:00", cierra: "2027-01-10T12:00" });
    expect(normalizar({ ...abierta, modo: "pausada" }, abierta, "uy", ahora)).toEqual({ ...abierta, modo: "pausada" });
  });

  it("sin nada guardado, el panel parte de CONVOCATORIA_CONFIG", () => {
    expect(programacionDe("uy", leerConfigEntorno('{"uy":{"estado":"abierta"}}'))).toEqual({ modo: "abierta" });
    expect(programacionDe("col", {})).toEqual({ modo: "pronto" });
    const conFechas = leerConfigEntorno('{"col":{"estado":"abierta","cierra":"2027-02-15","prorrogaHoras":6}}');
    const p = programacionDe("col", conFechas);
    expect(p).toEqual({ modo: "abierta", cierra: "2027-02-15T23:59", prorroga: "2027-02-16T06:00" });
    // La equivalencia es exacta: las mismas fases en los mismos instantes.
    const { cierraEn, prorrogaHasta } = plazoConvocatoria("col", { entorno: conFechas });
    for (const ms of [cierraEn! - 1000, cierraEn!, prorrogaHasta! - 1, prorrogaHasta!]) {
      expect(plazoConvocatoria("col", { entorno: { col: { programacion: p } }, ahora: ms }).fase).toBe(plazoConvocatoria("col", { entorno: conFechas, ahora: ms }).fase);
    }
  });
});

describe("el servidor decide en cada envío", () => {
  it("un segundo antes de abrir no entra; al abrir, sí", async () => {
    await dejar("uy", PROGRAMADA);
    ahoraEs(UY("2027-01-15T07:59:59"));
    expect(await enviar()).toEqual({ status: 409, error: "cerrada" });
    ahoraEs(UY("2027-01-15T08:00:00"));
    expect((await enviar()).status).toBe(201);
  });

  it("un segundo antes del cierre entra; un segundo después, sin haber empezado, no", async () => {
    await dejar("uy", { ...PROGRAMADA, prorroga: undefined });
    ahoraEs(CIERRE - 1000);
    expect((await enviar()).status).toBe(201);
    ahoraEs(CIERRE + 1000);
    expect(await enviar()).toEqual({ status: 409, error: "cerrada" });
  });

  it("quien empezó antes envía en la prórroga; quien empieza después o altera la hora, no; al terminar, nadie", async () => {
    await dejar("uy", PROGRAMADA);
    ahoraEs(CIERRE - 600_000);
    const { pase } = await consultar({ pais: "uy" });
    ahoraEs(CIERRE + HORA);
    expect(await consultar({ pais: "uy", pase })).toEqual({ fase: "prorroga", hasta: new Date(FIN).toISOString() });
    expect(await consultar({ pais: "uy" })).toEqual({ fase: "cerrada" });
    expect((await enviar({ iniciadoEn: CIERRE - HORA })).error).toBe("cerrada");
    expect((await enviar({ pase: `${pase}x` })).error).toBe("cerrada");
    expect((await enviar({ pase })).status).toBe(201);
    ahoraEs(FIN);
    expect((await enviar({ pase })).error).toBe("cerrada");
  });

  it("pausar o cerrar vale de inmediato, también para quien ya tenía el formulario abierto", async () => {
    const { pase } = await consultar({ pais: "uy" });
    await dejar("uy", { modo: "pausada" });
    expect(await enviar({ pase })).toEqual({ status: 503, error: "mantenimiento" });
    await dejar("uy", { modo: "cerrada", cierra: "2027-01-10T12:00" });
    expect(await enviar({ pase })).toEqual({ status: 409, error: "cerrada" });
    await dejar("uy", { modo: "abierta" });
    expect((await enviar({ pase })).status).toBe(201);
  });

  it("«Avísame cuando abran» sigue el estado guardado", async () => {
    const pedir = async () => (await avisar(peticion("/api/avisos", { pais: "col", correo: `aviso${n}@gmail.com` }))).status;
    await dejar("col", PROGRAMADA);
    expect(await pedir()).toBe(201);
    await dejar("col", { modo: "abierta" });
    expect(await pedir()).toBe(409);
  });

  it("un país con datos dañados queda en muy pronto y los demás siguen", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await dejar("col", { modo: "abierrta", cierra: 5 });
    const config = await configVigente();
    expect(plazoConvocatoria("col", { entorno: config }).fase).toBe("proxima");
    expect(plazoConvocatoria("uy", { entorno: config }).fase).toBe("abierta");
    expect((await enviar()).status).toBe(201);
    err.mockRestore();
  });
});

describe("guardar desde el panel", () => {
  it("solo Administración puede cambiar un país, y el intento sin permiso queda registrado", async () => {
    const cuerpo = { version: 0, modo: "cerrada" };
    expect((await cambiar("uy", cuerpo)).status).toBe(401);
    for (const rol of ["coordinador", "lector"] as const) expect((await cambiar("uy", cuerpo, await sesionDe(rol))).status).toBe(403);
    expect(await (await paises()).countDocuments()).toBe(0);
    expect(await (await getDb()).collection(COL_AUDITORIA).countDocuments({ accion: "pais_denegado", detalle: "pais=uy" })).toBe(2);
    const admin = await sesionDe("admin");
    expect((await cambiar("uy", cuerpo, admin, "https://otro.example")).status).toBe(403);
    expect((await cambiar("arg", cuerpo, admin)).status).toBe(404);
    expect((await cambiar("uy", cuerpo, admin)).status).toBe(200);
    expect(await (await getDb()).collection(COL_AUDITORIA).findOne({ accion: "pais_cambiado" })).toMatchObject({ detalle: "pais=uy; Estado: Abierta → Cerrada. Cierre: Sin fecha → 10 ene 2027, 12:00\u00a0p.\u00a0m." });
    expect((await enviar()).error).toBe("cerrada");
  });

  it("guarda quién, cuándo y qué cambió, y no toca a los demás países", async () => {
    expect(await cambiarPais("col", { version: 0, ...PROGRAMADA }, ANA)).toMatchObject({ ok: true });
    const v = await vistaPaises();
    expect(v.paises.map((p) => [p.pais, p.programacion.modo, p.version])).toEqual([["col", "programada", 1], ["ecu", "pronto", 0], ["pan", "pronto", 0], ["uy", "abierta", 0]]);
    expect(v.historial).toHaveLength(1);
    expect(v.historial[0]).toMatchObject({ pais: "col", quien: "Ana Prueba" });
    expect(v.historial[0]!.cambio).toMatch(/^Estado: Muy pronto → Programada\. Apertura: Sin fecha → 15 ene 2027, 8:00/);
    expect(v.paises[0]!.ultimoCambio).toBe("10 ene 2027, por Ana Prueba");
  });

  it("si otra persona guardó antes, no la pisa y devuelve lo que quedó", async () => {
    await cambiarPais("col", { version: 0, ...PROGRAMADA }, ANA);
    const r = await cambiarPais("col", { version: 0, modo: "abierta" }, { id: "b".repeat(24), nombre: "Otra" });
    expect(r).toMatchObject({ ok: false, error: "conflicto", actual: { version: 1, por: "Ana Prueba", programacion: PROGRAMADA } });
    expect((await (await paises()).findOne({ _id: "jc-2027:col" }))!.programacion).toEqual(PROGRAMADA);
  });

  it("dos guardados a la vez: entra uno solo", async () => {
    const r = await Promise.all(["Ana", "Beto", "Caro"].map((nombre) => cambiarPais("uy", { version: 0, modo: "pausada" }, { id: ANA.id, nombre })));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect((await (await paises()).findOne({ _id: "jc-2027:uy" }))!.historial).toHaveLength(1);
  });

  it("rechaza en el servidor lo que la pantalla no dejaría guardar", async () => {
    const admin = await sesionDe("admin");
    expect((await cambiar("col", { version: 0, ...PROGRAMADA, abre: "2027-01-01T08:00" }, admin)).cuerpo).toMatchObject({ errores: { abre: expect.stringContaining("futura") } });
    for (const malo of [{ modo: "abierta" }, { version: 0, modo: "otro" }, { version: 0, modo: "abierta", cierra: "2027-02-30T10:00" }, { version: 0, modo: "abierta", extra: 1 }]) {
      expect((await cambiar("col", malo, admin)).status).toBe(400);
    }
    expect(await (await paises()).countDocuments()).toBe(0);
  });

  it("el historial incluye los cambios automáticos, solo mientras esa programación estuvo vigente", () => {
    const en = new Date(UY("2027-01-10T12:00:00"));
    const uno = { en, por: "Ana", antes: { modo: "pronto" } as Programacion, despues: PROGRAMADA };
    const ver = (cambios: (typeof uno)[], t: number) => movimientosDe("uy", cambios, t).map((m) => [m.quien, m.cambio.split(".")[0]]);
    expect(ver([uno], FIN + 1).slice(1)).toEqual([[null, "Estado: Programada → Abierta"], [null, "Estado: Abierta → En prórroga"], [null, "Estado: En prórroga → Cerrada"]]);
    const pausa = { en: new Date(UY("2027-02-01T10:00:00")), por: "Beto", antes: PROGRAMADA, despues: { ...PROGRAMADA, modo: "pausada" } as Programacion };
    expect(ver([uno, pausa], FIN + 1).map(([q]) => q)).toEqual(["Ana", null, "Beto"]);
  });
});

describe("lo que ve el público", () => {
  it("programada: la landing, el formulario y la lista de países dicen el día de apertura", async () => {
    await dejar("col", PROGRAMADA);
    await dejar("uy", { modo: "programada", abre: "2027-01-20T09:00" });
    const config = await configVigente();
    const col = textoDe(createElement(Landing, { pais: "col", config }));
    expect(col).toContain("Abrimos las inscripciones en Colombia el 15 de enero.");
    expect(col).toContain("Las inscripciones abren el 15 de enero");
    expect(textoDe(createElement(LandingUy2027, { config }))).toContain("Las preinscripciones abren el 20 de enero");
    expect(textoDe(await PaginaInscripcion({ pais: "col", config }))).toContain("Las inscripciones en Colombia abren el 15 de enero");
    expect(textoDe(PaginaPaises({ config }))).toMatch(/Colombia\s*Abre el 15 de enero/);
  });

  it("programada muestra la cuenta regresiva; «muy pronto» no acepta una apertura escrita", async () => {
    for (const p of ["col", "ecu", "pan"] as const) {
      const html = renderToStaticMarkup(createElement(Landing, { pais: p, config: { [p]: { programacion: { modo: "programada", abre: "2027-01-15T00:00", cierra: "2027-02-15T23:59", prorroga: "2027-02-16T06:00" } } } }));
      expect(html, p).toContain('role="timer" aria-label="Las inscripciones abren el 15 de enero"');
    }
    const ahora = Date.parse("2026-12-22T03:00:00Z");
    expect(erroresDe({ modo: "programada", abre: "2027-01-15T00:00", cierra: "2027-02-15T23:59", prorroga: "2027-02-16T06:00" }, "col", ahora)).toEqual({});
    expect(erroresDe({ modo: "pronto", abre: "2027-01-15T00:00" }, "col", ahora).abre).toContain("Programada");
    expect(erroresDe({ modo: "pronto" }, "col", ahora)).toEqual({});
  });

  it("se puede ampliar el cierre de un país abierto, en prórroga o ya cerrado", () => {
    const abierta: Programacion = { ...FECHAS, modo: "abierta" };
    const mas = { cierra: "2027-02-20T23:59", prorroga: "2027-02-21T06:00" };
    for (const ahora of [UY("2027-02-10T12:00:00"), CIERRE + HORA, FIN + HORA]) {
      const nueva = normalizar({ ...abierta, ...mas }, abierta, "uy", ahora);
      expect(erroresDe(nueva, "uy", ahora)).toEqual({});
      expect(nueva).toMatchObject({ modo: "abierta", ...mas });
      expect(faseDe(nueva, "uy", ahora)).toBe("abierta");
      expect(faseDe(nueva, "uy", UY("2027-02-20T23:59:59"))).toBe("abierta");
    }
  });

  it("pausada muestra el aviso; cerrada, que ya cerró; «muy pronto» guardado en el panel no anuncia fecha", async () => {
    const ver = async (p: Programacion) => { await dejar("col", p); return textoDe(createElement(Landing, { pais: "col", config: await configVigente() })); };
    expect(await ver({ modo: "pausada" })).toContain("Estamos haciendo mejoras en Colombia.");
    expect(await ver({ modo: "cerrada" })).toContain("Las inscripciones en Colombia ya cerraron.");
    const pronto = await ver({ modo: "pronto" });
    expect(pronto).toContain("Muy pronto abrimos las inscripciones en Colombia.");
    expect(pronto).not.toContain("15 de enero");
    expect(textoDe(createElement(Landing, { pais: "col", config: {} }))).toContain("15 de enero");
  });

  it("el estado público dice lo mismo que las páginas, sin fechas de cierre ni datos de personas", async () => {
    await dejar("col", PROGRAMADA);
    const res = await estado();
    expect(res.headers.get("cache-control")).toContain("s-maxage=10");
    expect(await res.json()).toEqual({ col: `proxima:${Date.parse("2027-01-15T08:00:00-05:00")}`, pan: "proxima", ecu: "proxima", uy: "abierta" });
  });
});

describe("si la base no responde", () => {
  it("en producción la página falla a propósito (queda la última buena); al construir usa CONVOCATORIA_CONFIG; el estado público responde 503", async () => {
    const silencio = [vi.spyOn(console, "error").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
    const uri = env.MONGODB_URI;
    await cerrarDb();
    delete env.MONGODB_URI;
    reiniciarEntorno();
    try {
      env.NODE_ENV = "production";
      await expect(configDePaginas()).rejects.toThrow();
      env.NEXT_PHASE = "phase-production-build";
      expect(await configDePaginas()).toEqual({ uy: { estado: "abierta" } });
      expect((await estado()).status).toBe(503);
    } finally {
      env.NODE_ENV = "test";
      delete env.NEXT_PHASE;
      env.MONGODB_URI = uri;
      reiniciarEntorno();
      silencio.forEach((s) => s.mockRestore());
    }
  });
});
