// Prórroga del cierre: solo envía quien ya había empezado, comprobado con datos del servidor (plazo.ts).
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { leerConfigEntorno, plazoConvocatoria } from "@/shared/config/convocatoria";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { firmarEnlace } from "@/shared/security/firma";
import { COL_BORRADORES } from "@/modules/inscripcion/borradores/repository";
import { datosParaRetomar } from "@/modules/inscripcion/borradores/service";
import { firmarPase, inicioDePase } from "@/modules/inscripcion/plazo";
import { COLECCION } from "@/modules/inscripcion/repository";
import { COL_SEGUIMIENTO } from "@/modules/inscripcion/seguimiento/repository";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { POST as plazo } from "@/app/api/inscripciones/plazo/route";
import { cedulaUy, inscripcionUy } from "./inscripcion-datos";

const env = process.env as Record<string, string | undefined>;
const CIERRE = Date.parse("2027-02-16T00:00:00-05:00");
const HORA = 3_600_000;
const FIN = CIERRE + 6 * HORA;
const CONFIG = { uy: { estado: "abierta", cierra: "2027-02-15", prorrogaHoras: 6 }, col: { estado: "abierta", cierra: "2027-02-15" } };

let mongo: MongoMemoryServer;
let n = 1;

/** Fija la hora del servidor. Solo Date: los temporizadores del driver de Mongo siguen reales. */
const ahoraEs = (ms: number) => vi.setSystemTime(ms);

const peticion = (ruta: string, cuerpo: unknown, origin = "http://localhost") =>
  new Request(`http://localhost${ruta}`, {
    method: "POST", body: JSON.stringify(cuerpo),
    headers: { host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.40.${Math.floor(n / 250)}.${n++ % 250}` },
  });

async function enviar(sobre: Record<string, unknown> = {}, datos: Record<string, unknown> = {}) {
  const res = await inscribir(peticion("/api/inscripciones", {
    pais: "uy", datos: inscripcionUy({ documento: cedulaUy(4_100_000 + n), correo: `persona${n}@gmail.com`, ...datos }), idempotencia: randomUUID(), ...sobre,
  }));
  return { status: res.status, cuerpo: (await res.json()) as Record<string, unknown> };
}
const consultar = async (cuerpo: Record<string, unknown>) => (await plazo(peticion("/api/inscripciones/plazo", cuerpo))).json() as Promise<Record<string, unknown>>;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { NODE_ENV: "test", MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_prorroga", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "secreto-de-prueba-de-al-menos-treinta-y-dos-caracteres" });
  delete env.TURNSTILE_SECRET_KEY;
});
beforeEach(() => {
  env.CONVOCATORIA_CONFIG = JSON.stringify(CONFIG);
  reiniciarEntorno();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(async () => {
  await esperarSegundoPlano();
  vi.useRealTimers();
});
afterAll(async () => {
  await cerrarDb();
  await mongo?.stop();
});

describe("fases del plazo", () => {
  const entorno = leerConfigEntorno(JSON.stringify(CONFIG));
  const fase = (ahora: number, pais: "uy" | "col" = "uy") => plazoConvocatoria(pais, { entorno, ahora }).fase;

  it("abierta hasta la medianoche, prórroga 6 horas y luego cerrada", () => {
    expect(fase(CIERRE - 1000)).toBe("abierta");
    expect(fase(CIERRE)).toBe("prorroga");
    expect(fase(FIN - 1)).toBe("prorroga");
    expect(fase(FIN)).toBe("cerrada");
  });

  it("sin prorrogaHoras no hay prórroga, y «cerrada» a mano cierra de una vez", () => {
    expect(fase(CIERRE + 1000, "col")).toBe("cerrada");
    const aMano = leerConfigEntorno('{"uy":{"estado":"cerrada","cierra":"2027-02-15","prorrogaHoras":6}}');
    expect(plazoConvocatoria("uy", { entorno: aMano, ahora: CIERRE + 1000 }).fase).toBe("cerrada");
  });

  it("mantenimiento manda sobre la prórroga y un valor inválido no abre el país", () => {
    const m = leerConfigEntorno('{"uy":{"estado":"mantenimiento","cierra":"2027-02-15","prorrogaHoras":6}}');
    expect(plazoConvocatoria("uy", { entorno: m, ahora: CIERRE + 1000 }).fase).toBe("mantenimiento");
    const mal = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(leerConfigEntorno('{"uy":{"estado":"abierta","prorrogaHoras":500}}')).toEqual({ uy: { estado: "proxima" } });
    mal.mockRestore();
  });
});

describe("enviar alrededor del cierre", () => {
  it("un segundo antes entra; justo después, sin haber empezado, no", async () => {
    ahoraEs(CIERRE - 1000);
    expect((await enviar()).status).toBe(201);
    ahoraEs(CIERRE + 1000);
    const r = await enviar();
    expect(r.status).toBe(409);
    expect(r.cuerpo.error).toBe("cerrada");
  });

  it("quien abrió el formulario antes puede enviar en la prórroga, y queda registrado con qué se comprobó", async () => {
    ahoraEs(CIERRE - 10 * 60_000);
    const { fase, pase } = await consultar({ pais: "uy" });
    expect(fase).toBe("abierta");
    ahoraEs(CIERRE + 2 * HORA);
    expect(await consultar({ pais: "uy", pase })).toEqual({ fase: "prorroga", hasta: "2027-02-16T11:00:00.000Z" });
    const r = await enviar({ pase });
    expect(r.status).toBe(201);
    expect(await (await getDb()).collection(COLECCION).findOne({ radicado: r.cuerpo.radicado })).toMatchObject({ prorroga: "pase" });
    ahoraEs(FIN);
    expect((await enviar({ pase })).cuerpo.error).toBe("cerrada");
    expect(await consultar({ pais: "uy", pase })).toEqual({ fase: "cerrada" });
  });

  it("la hora que manda el navegador no sirve, ni un pase alterado, de otro país, de otra convocatoria o de otro propósito", async () => {
    ahoraEs(CIERRE - HORA);
    const bueno = firmarPase("uy", Date.now());
    const deColombia = firmarPase("col", Date.now());
    const deBaja = firmarEnlace(`jc-2027|uy|${Date.now()}`, "baja", 30);
    env.CONVOCATORIA_ID = "jc-2026"; reiniciarEntorno();
    const deOtroAno = firmarPase("uy", Date.now());
    env.CONVOCATORIA_ID = "jc-2027"; reiniciarEntorno();
    const [datos, firma] = bueno.split(".") as [string, string];
    const carga = JSON.parse(Buffer.from(datos, "base64url").toString()) as { i: string };
    const alterado = `${Buffer.from(JSON.stringify({ ...carga, i: "jc-2027|uy|1" })).toString("base64url")}.${firma}`;
    ahoraEs(CIERRE + HORA);
    const tardio = firmarPase("uy", Date.now());
    expect((await enviar({ iniciadoEn: CIERRE - 5 * HORA })).cuerpo.error).toBe("cerrada");
    for (const pase of [deColombia, deBaja, deOtroAno, alterado, tardio, "basura", ""]) expect((await enviar({ pase })).cuerpo.error, pase).toBe("cerrada");
    expect((await enviar({ pase: bueno })).status).toBe(201);
  });

  it("después del cierre no se entregan pases nuevos", async () => {
    ahoraEs(CIERRE + 1);
    expect(await consultar({ pais: "uy" })).toEqual({ fase: "cerrada" });
    env.CONVOCATORIA_CONFIG = "{}"; reiniciarEntorno();
    expect(await consultar({ pais: "uy" })).toEqual({ fase: "proxima" });
  });

  it("sin pase, sirven el borrador del correo o la sesión de seguimiento creados antes del cierre", async () => {
    const db = await getDb();
    const borrador = (correo: string, creadoEn: number) => ({ convocatoria: "jc-2027", pais: "uy", correo, estado: "incompleto", creadoEn: new Date(creadoEn), expiraEn: new Date("2099-01-01"), ultimaActividad: new Date(creadoEn), ultimoPaso: "estudios", recordatoriosEnviados: 0 });
    await db.collection(COL_BORRADORES).insertMany([borrador("antes@gmail.com", CIERRE - HORA), borrador("despues@gmail.com", CIERRE + 60_000)]);
    const [con, sin] = [randomUUID(), randomUUID()];
    const sesion = (_id: string, pasosCompletados: string[]) => ({ _id, convocatoria: "jc-2027", pais: "uy", creadoEn: new Date(CIERRE - HORA), actualizadoEn: new Date("2099-01-01"), pasosCompletados });
    await db.collection<{ _id: string }>(COL_SEGUIMIENTO).insertMany([sesion(con, ["ubicacion"]), sesion(sin, [])]);
    ahoraEs(CIERRE + HORA);
    expect((await enviar({}, { correo: "Antes@Gmail.com" })).status).toBe(201);
    expect((await enviar({}, { correo: "despues@gmail.com" })).cuerpo.error).toBe("cerrada");
    expect((await enviar({ sesion: con })).status).toBe(201);
    expect((await enviar({ sesion: sin })).cuerpo.error).toBe("cerrada");
  });

  it("un correo con forma rara no rompe la consulta ni abre la puerta", async () => {
    ahoraEs(CIERRE + HORA);
    expect((await enviar({}, { correo: { $ne: null } })).cuerpo.error).toBe("cerrada");
  });

  it("el enlace del recordatorio trae un pase con la fecha del borrador (sirve desde otro dispositivo)", async () => {
    ahoraEs(CIERRE + HORA);
    const b = await (await getDb()).collection(COL_BORRADORES).findOne({ correo: "despues@gmail.com" });
    const d = await datosParaRetomar(firmarEnlace(b!._id.toHexString(), "retomar", 7), "uy");
    expect(inicioDePase(d!.pase, "uy")).toBe(CIERRE + 60_000);
  });

  it("la consulta exige el mismo origen", async () => {
    ahoraEs(CIERRE - HORA);
    expect((await plazo(peticion("/api/inscripciones/plazo", { pais: "uy" }, "https://otro.example"))).status).toBe(403);
  });
});
