// Borradores de inscripción, retomar con enlace firmado, baja de recordatorios y envío de recordatorios.
// MongoDB en memoria; correo simulado (nunca se llama a SES).
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { usarNotificador, type Correo } from "@/shared/notificaciones/notificador";
import { firmarEnlace, verificarEnlace } from "@/shared/security/firma";
import { POST as guardar } from "@/app/api/borradores/route";
import { POST as retomar } from "@/app/api/borradores/retomar/route";
import { POST as baja } from "@/app/api/borradores/baja/route";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { COL_BORRADORES } from "@/modules/inscripcion/borradores/repository";
import { enviarRecordatorios, listarIncompletas, resumenIncompletas } from "@/modules/inscripcion/borradores/service";
import { cedulaUy, inscripcionUy } from "./inscripcion-datos";

const env = process.env as Record<string, string | undefined>;
let mongo: MongoMemoryServer;
let ip = 1;
let cedula = 7_400_000;
const enviados: Correo[] = [];
const alcanceUy = { paises: ["uy" as const], verSensibles: false };

function post(fn: (r: Request) => Promise<Response>, url: string, cuerpo: unknown, headers: Record<string, string> = {}) {
  return fn(new Request(`http://localhost${url}`, {
    method: "POST", body: JSON.stringify(cuerpo),
    headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", "user-agent": "UA", "x-real-ip": `10.68.0.${ip++ % 250}`, ...headers },
  }));
}
const col = async () => (await getDb()).collection(COL_BORRADORES);
const buscar = async (correo: string) => (await col()).findOne({ correo });

async function borrador(correo: string, extra: Record<string, unknown> = {}) {
  const r = await post(guardar, "/api/borradores", { pais: "uy", correo, nombres: "maría josé", apellidos: "PÉREZ", whatsapp: "091 234 567", sede: "paysandu", paso: "estudios", origen: { utm_campaign: "uy-dic" }, ...extra });
  expect(r.status).toBe(204);
  return (await buscar(correo.toLowerCase()))!;
}
/** Pone la última actividad hace 2 días (para que quede «pendiente de recordatorio»). */
const envejecer = async (correo: string) => (await col()).updateOne({ correo }, { $set: { ultimaActividad: new Date(Date.now() - 48 * 3_600_000) } });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, {
    MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_borradores", CONVOCATORIA_ID: "jc-2027", NODE_ENV: "test", RATE_LIMIT_INSCRIPCION: "60",
    SESSION_SECRET: "secreto-de-prueba-de-al-menos-treinta-y-dos-caracteres", APP_URL: "https://convocatoria.tocaunavida.org",
  });
  env.CONVOCATORIA_CONFIG = JSON.stringify({ uy: { estado: "abierta", cierra: "2099-12-18" } });
  delete env.TURNSTILE_SECRET_KEY;
  usarNotificador({ activo: true, enviar: async (c) => { enviados.push(c); return { ok: true, messageId: `m-${enviados.length}` }; } });
  reiniciarEntorno();
});

afterEach(async () => {
  await esperarSegundoPlano();
  enviados.length = 0;
});

afterAll(async () => {
  usarNotificador(undefined);
  await cerrarDb();
  await mongo?.stop();
});

describe("guardar borrador", () => {
  it("solo datos de contacto, normalizados, con país, sede, UTM, último paso y borrado 60 días tras el cierre", async () => {
    const b = await borrador("Ana.Gomez@Gmail.com", { genero: "femenino", ingresos: "1a2", documento: "12345672" });
    expect(b).toMatchObject({ pais: "uy", correo: "ana.gomez@gmail.com", nombres: "María José", apellidos: "Pérez", whatsapp: "+59891234567", sede: "paysandu", ultimoPaso: "estudios", estado: "incompleto", recordatoriosEnviados: 0, utm: { campaign: "uy-dic" } });
    for (const k of ["genero", "ingresos", "documento"]) expect(b).not.toHaveProperty(k);
    expect((b.expiraEn as Date).toISOString()).toBe(new Date(Date.parse("2099-12-18T23:59:59-03:00") + 60 * 86_400_000).toISOString());
  });

  it("uno por correo: al avanzar se actualiza el último paso", async () => {
    await borrador("uno.solo@gmail.com");
    await borrador("uno.solo@gmail.com", { paso: "sociodemograficos" });
    expect(await (await col()).countDocuments({ correo: "uno.solo@gmail.com" })).toBe(1);
    expect(await buscar("uno.solo@gmail.com")).toMatchObject({ ultimoPaso: "sociodemograficos" });
  });

  it("rechaza otro origen y correos inválidos", async () => {
    expect((await post(guardar, "/api/borradores", { pais: "uy", correo: "a@b.com", paso: "estudios" }, { origin: "https://otro.sitio" })).status).toBe(403);
    expect((await post(guardar, "/api/borradores", { pais: "uy", correo: "no-es-correo", paso: "estudios" })).status).toBe(400);
  });

  it("al completar la inscripción el borrador queda completado y no vuelve a incompleto", async () => {
    const datos = inscripcionUy({ documento: cedulaUy(cedula++), correo: "termina.bien@gmail.com" });
    await borrador("termina.bien@gmail.com");
    const r = await post(inscribir, "/api/inscripciones", { pais: "uy", datos, sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia: randomUUID() });
    expect(r.status).toBe(201);
    await esperarSegundoPlano();
    expect(await buscar("termina.bien@gmail.com")).toMatchObject({ estado: "completado" });
    await borrador("termina.bien@gmail.com", { paso: "personales" });
    expect(await buscar("termina.bien@gmail.com")).toMatchObject({ estado: "completado" });
  });
});

describe("retomar con enlace firmado", () => {
  it("el borrador guarda el identificador del avance local y retomar lo devuelve (sin más datos)", async () => {
    const local = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const b = await borrador("vinculado@gmail.com", { local, paso: "sociodemograficos" });
    expect(b).toMatchObject({ idLocal: local, ultimoPaso: "sociodemograficos" });
    const r = await post(retomar, "/api/borradores/retomar", { token: firmarEnlace((b._id as ObjectId).toHexString(), "retomar", 7), pais: "uy" });
    expect((await r.json()).datos).toMatchObject({ correo: "vinculado@gmail.com", ultimoPaso: "sociodemograficos", local });
    // Un identificador que no es un UUID no se acepta.
    expect((await post(guardar, "/api/borradores", { pais: "uy", correo: "otro@gmail.com", paso: "estudios", local: "x".repeat(36) })).status).toBe(400);
  });

  it("con firma válida devuelve solo los datos de contacto; el id solo, una firma alterada o vencida no sirven", async () => {
    const b = await borrador("retoma@gmail.com");
    const id = (b._id as ObjectId).toHexString();
    const token = firmarEnlace(id, "retomar", 7);
    const ok = await post(retomar, "/api/borradores/retomar", { token, pais: "uy" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ datos: { nombres: "María José", apellidos: "Pérez", correo: "retoma@gmail.com", whatsapp: "91234567", sede: "paysandu", ultimoPaso: "estudios", pase: expect.any(String) } });
    for (const malo of [id, `${token}x`, firmarEnlace(id, "baja", 7), firmarEnlace(id, "retomar", 7, Date.now() - 8 * 86_400_000)]) {
      expect((await post(retomar, "/api/borradores/retomar", { token: malo, pais: "uy" })).status).toBe(410);
    }
    expect((await post(retomar, "/api/borradores/retomar", { token, pais: "col" })).status).toBe(410);
    expect(verificarEnlace(token, "retomar")).toBe(id);
  });
});

describe("recordatorios", () => {
  it("envía con voseo y enlaces de retomar y baja; máximo 2; nunca a quien completó o pidió la baja", async () => {
    const b = await borrador("recordar@gmail.com");
    const otro = await borrador("dio.baja@gmail.com");
    const listo = await borrador("ya.termino@gmail.com");
    await (await col()).updateOne({ _id: listo._id }, { $set: { estado: "completado" } });
    for (const c of ["recordar@gmail.com", "dio.baja@gmail.com"]) await envejecer(c);

    // Baja con el enlace del correo: se respeta siempre.
    const tBaja = firmarEnlace((otro._id as ObjectId).toHexString(), "baja", 365);
    expect((await post(baja, "/api/borradores/baja", { token: tBaja })).status).toBe(200);
    expect((await post(baja, "/api/borradores/baja", { token: (otro._id as ObjectId).toHexString() })).status).toBe(410);

    const ids = [b, otro, listo].map((x) => (x._id as ObjectId).toHexString());
    expect(await enviarRecordatorios(ids, alcanceUy, "prueba")).toMatchObject({ enviados: 1, omitidos: 2, fallidos: 0 });
    const c = enviados[0]!;
    expect(c.para).toBe("recordar@gmail.com");
    expect(c.asunto).toContain("preinscripción");
    expect(c.texto).toContain("Retomar mi preinscripción: https://convocatoria.tocaunavida.org/inscripcion/uruguay?retomar=");
    expect(c.texto).toContain("podés empezar de nuevo");
    expect(c.texto).toContain("No quiero recibir más recordatorios: https://convocatoria.tocaunavida.org/recordatorios/baja?t=");
    for (const dato of ["091", "+598", "Pérez"]) expect(c.texto).not.toContain(dato);

    expect((await enviarRecordatorios([ids[0]!], alcanceUy, "prueba")).enviados).toBe(1);
    expect((await enviarRecordatorios([ids[0]!], alcanceUy, "prueba")).enviados).toBe(0);
    const d = await buscar("recordar@gmail.com");
    expect(d).toMatchObject({ recordatoriosEnviados: 2 });
    expect(d!.recordatorios).toHaveLength(2);
    expect(d!.recordatorios[0]).toMatchObject({ estado: "enviado", messageId: "m-1", por: "prueba" });
  });

  it("fuera del alcance por país no envía; sin SES no envía nada", async () => {
    const b = await borrador("alcance@gmail.com");
    expect((await enviarRecordatorios([(b._id as ObjectId).toHexString()], { paises: ["col"], verSensibles: false }, "prueba")).enviados).toBe(0);
    usarNotificador({ activo: false, enviar: async () => ({ ok: false, desactivado: true, error: "off" }) });
    try {
      expect(await enviarRecordatorios([(b._id as ObjectId).toHexString()], alcanceUy, "prueba")).toMatchObject({ enviados: 0, desactivado: true });
    } finally {
      usarNotificador({ activo: true, enviar: async (c) => { enviados.push(c); return { ok: true, messageId: `m-${enviados.length}` }; } });
    }
  });

  it("filtro por sede en Incompletas: con sede y sin sede (sin ciudad todavía solo aparece sin filtro); paso con voseo", async () => {
    await borrador("sede.colonia@gmail.com", { sede: "colonia", paso: "perfil" });
    await borrador("sin.sede@gmail.com", { sede: undefined });
    const colonia = await listarIncompletas(alcanceUy, { sede: "colonia" });
    expect(colonia.map((f) => f.correo)).toEqual(["sede.colonia@gmail.com"]);
    expect(colonia[0]!.ultimoPasoNombre).toBe("Sobre vos");
    const paysandu = (await listarIncompletas(alcanceUy, { sede: "paysandu" })).map((f) => f.correo);
    expect(paysandu).not.toContain("sin.sede@gmail.com");
    expect(paysandu).not.toContain("sede.colonia@gmail.com");
    expect((await listarIncompletas(alcanceUy, {})).map((f) => f.correo)).toEqual(expect.arrayContaining(["sede.colonia@gmail.com", "sin.sede@gmail.com"]));
  });

  it("lista de pendientes (más de 24 h sin actividad) y cuántas completaron después de un recordatorio", async () => {
    await borrador("reciente@gmail.com");
    const viejo = await borrador("viejo@gmail.com");
    await envejecer("viejo@gmail.com");
    const pendientes = await listarIncompletas(alcanceUy, { pendientes: true });
    expect(pendientes.map((f) => f.correo)).toContain("viejo@gmail.com");
    expect(pendientes.map((f) => f.correo)).not.toContain("reciente@gmail.com");
    expect(pendientes.find((f) => f.correo === "viejo@gmail.com")!.mensajeWhatsapp).toContain("Podés retomarla acá");

    await enviarRecordatorios([(viejo._id as ObjectId).toHexString()], alcanceUy, "prueba");
    const antes = (await resumenIncompletas(alcanceUy)).recuperadas;
    await (await col()).updateOne({ _id: viejo._id }, { $set: { estado: "completado", completadoEn: new Date(Date.now() + 1000) } });
    expect((await resumenIncompletas(alcanceUy)).recuperadas).toBe(antes + 1);
  });
});
