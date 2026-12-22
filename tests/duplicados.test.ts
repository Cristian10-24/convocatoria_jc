// La misma persona con otro documento, enlace para ver la inscripción, correo compartido o único, y posibles duplicados.
// MongoDB en memoria; correo simulado. Todos los datos son falsos.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { COL_PAISES } from "@/shared/convocatoria/almacen";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { usarNotificador, type Correo } from "@/shared/notificaciones/notificador";
import { firmarEnlace } from "@/shared/security/firma";
import { mismoNombre } from "@/shared/validation/textos";
import { POST as guardarBorrador } from "@/app/api/borradores/route";
import { POST as baja } from "@/app/api/borradores/baja/route";
import { POST as consulta } from "@/app/api/inscripciones/consulta/route";
import { POST as enlace } from "@/app/api/inscripciones/enlace/route";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { POST as yaInscrita } from "@/app/api/inscripciones/ya-inscrita/route";
import { COL_BORRADORES, MAX_POR_CORREO, type Borrador } from "@/modules/inscripcion/borradores/repository";
import { MAX_ENLACES_HORA } from "@/modules/inscripcion/consulta";
import { definicion as col } from "@/modules/inscripcion/paises/col";
import { definicion as pan } from "@/modules/inscripcion/paises/pan";
import { agruparDuplicados, posiblesDuplicados, type Candidata } from "@/modules/inscripcion/panel/duplicados";
import { COLECCION } from "@/modules/inscripcion/repository";
import { claveDocumento } from "@/modules/inscripcion/schema";
import { cambiarPais } from "@/modules/paises/service";
import { cedulaUy, haceAnios } from "./inscripcion-datos";
import { nuevaCol, nuevaUy } from "./inscripcion-paises-datos";

const env = process.env as Record<string, string | undefined>;
let mongo: MongoMemoryServer;
let n = 1;
const enviados: Correo[] = [];
type Cuerpo = { error?: string; errores?: Record<string, string>; paso?: string; permiso?: string; radicado?: string; yaExistia?: boolean; inscripcion?: { radicado: string; secciones: { titulo: string }[] } };

async function post(fn: (r: Request) => Promise<Response>, cuerpo: unknown) {
  const res = await fn(new Request("http://localhost/api/x", {
    method: "POST", body: JSON.stringify(cuerpo),
    headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", "user-agent": "UA", "x-real-ip": `10.77.${Math.floor(n / 250)}.${n++ % 250}` },
  }));
  const texto = await res.text();
  return { status: res.status, cuerpo: (texto ? JSON.parse(texto) : {}) as Cuerpo };
}
const enviar = (pais: PaisSlug, datos: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  post(inscribir, { pais, datos, sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia: randomUUID(), ...extra });
const borradores = async () => (await getDb()).collection<Borrador>(COL_BORRADORES);
const guardar = (correo: string, nombres: string, extra: Record<string, unknown> = {}) => post(guardarBorrador, { pais: "uy", correo, nombres, apellidos: "Prueba Díaz", paso: "estudios", ...extra });
const correoUnico = async (pais: PaisSlug, activo: boolean) =>
  (await getDb()).collection<{ _id: string }>(COL_PAISES).replaceOne({ _id: `jc-2027:${pais}` }, { convocatoria: "jc-2027", pais, version: 1, programacion: { modo: "abierta", ...(activo ? { correoUnico: true } : {}) }, historial: [] } as never, { upsert: true });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, {
    NODE_ENV: "test", MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_duplicados", CONVOCATORIA_ID: "jc-2027", RATE_LIMIT_INSCRIPCION: "60",
    SESSION_SECRET: "secreto-de-prueba-de-al-menos-treinta-y-dos-caracteres", APP_URL: "https://convocatoria.tocaunavida.org",
    CONVOCATORIA_CONFIG: JSON.stringify({ uy: { estado: "abierta" }, col: { estado: "abierta" } }),
  });
  delete env.TURNSTILE_SECRET_KEY;
  reiniciarEntorno();
  // Como está hoy la base publicada: un solo borrador por correo.
  await (await borradores()).createIndex({ convocatoria: 1, pais: 1, correo: 1 }, { unique: true, name: "uno_por_correo" });
});
beforeEach(() => usarNotificador({ activo: true, enviar: async (c) => { enviados.push(c); return { ok: true, messageId: "m" }; } }));
afterEach(async () => {
  await esperarSegundoPlano();
  enviados.length = 0;
  const db = await getDb();
  for (const c of [COLECCION, COL_BORRADORES, COL_PAISES]) await db.collection(c).deleteMany({});
});
afterAll(async () => {
  usarNotificador(undefined);
  await cerrarDb();
  await mongo?.stop();
});

describe("la misma persona con otro tipo de documento", () => {
  it("Colombia: la tarjeta de identidad y la cédula con el mismo número son una sola persona, también a la vez", async () => {
    expect((await enviar("col", nuevaCol({ tipoDocumento: "ti", documento: "1020304050" }))).status).toBe(201);
    const r = await enviar("col", nuevaCol({ tipoDocumento: "cc", documento: "1020304050", correo: "otro@gmail.com" }));
    expect(r).toMatchObject({ status: 409, cuerpo: { error: "duplicado", permiso: expect.any(String) } });
    const par = await Promise.all(["ti", "cc"].map((tipoDocumento) => enviar("col", nuevaCol({ tipoDocumento, documento: "1020304051" }))));
    expect(par.map((x) => x.status).sort()).toEqual([201, 409]);
    // Un pasaporte con el mismo número no es el mismo documento.
    expect((await enviar("col", nuevaCol({ tipoDocumento: "ppt", documento: "1020304050" }))).status).toBe(201);
  });

  it("Panamá: cédula juvenil y cédula, sin contar ceros a la izquierda", () => {
    const { tiposDocumento: t } = pan.config;
    expect(claveDocumento(t, "cedula_juvenil", "8-0123-0456")).toBe(claveDocumento(t, "cedula", "8-123-456"));
    expect(claveDocumento(t, "cedula", "8-123-456")).not.toBe(claveDocumento(t, "cedula", "8-1234-56"));
    expect(claveDocumento(col.config.tiposDocumento, "ce", "1234567")).toBe("ce:1234567");
  });

  it("reconoce las inscripciones guardadas antes de este cambio (sin la clave nueva)", async () => {
    const datos = nuevaUy({ documento: cedulaUy(4_100_001) });
    await enviar("uy", datos);
    await (await getDb()).collection(COLECCION).updateMany({}, { $unset: { claveDocumento: "" } });
    expect((await enviar("uy", datos)).cuerpo).toMatchObject({ error: "duplicado", permiso: expect.any(String) });
  });
});

describe("ver mi inscripción con un enlace al correo", () => {
  const datos = () => nuevaCol({ documento: "1030405060", correo: "duena@gmail.com" });
  const quien = { pais: "col", tipoDocumento: "cc", documento: "1030405060", fechaNacimiento: haceAnios(19) };

  it("avisa antes de llenar todo, solo a quien sabe el documento y la fecha de nacimiento", async () => {
    expect((await post(yaInscrita, quien)).cuerpo).toEqual({});
    await enviar("col", datos());
    expect((await post(yaInscrita, quien)).cuerpo.permiso).toEqual(expect.any(String));
    expect((await post(yaInscrita, { ...quien, fechaNacimiento: haceAnios(20) })).cuerpo).toEqual({});
    expect((await post(yaInscrita, { ...quien, tipoDocumento: "inventado" })).cuerpo).toEqual({});
    // Adivinar la fecha: a los 10 intentos con el mismo documento se frena.
    for (let i = 0; i < 6; i++) await post(yaInscrita, { ...quien, fechaNacimiento: "2000-01-01" });
    expect((await post(yaInscrita, quien)).status).toBe(429);
  });

  it("el enlace va al correo registrado, no a la pantalla, y muestra la inscripción sin datos sociodemográficos", async () => {
    const { radicado } = (await enviar("col", datos())).cuerpo;
    await esperarSegundoPlano();
    enviados.length = 0;
    const { permiso } = (await enviar("col", datos())).cuerpo;
    // El permiso no lleva nada que la persona no haya escrito.
    const carga = Buffer.from(permiso!.split(".")[0]!, "base64url").toString();
    for (const dato of ["duena@", radicado!, "luc"]) expect(carga.toLowerCase()).not.toContain(dato.toLowerCase());

    expect(await post(enlace, { permiso })).toEqual({ status: 200, cuerpo: { ok: true } });
    const c = enviados[0]!;
    expect(c.para).toBe("duena@gmail.com");
    for (const dato of ["1030405060", "300123", radicado!]) expect(c.texto).not.toContain(dato);
    const token = /\/mi-inscripcion#(\S+)/.exec(c.texto)![1]!;
    const r = await post(consulta, { token });
    expect(r.cuerpo.inscripcion).toMatchObject({ radicado, nombre: "Lucía", pais: "Colombia" });
    expect(r.cuerpo.inscripcion!.secciones.map((s) => s.titulo)).toEqual(["Ciudad", "Datos personales", "Estudios y conectividad"]);
    expect(JSON.stringify(r.cuerpo)).not.toMatch(/Femenino|Ingresos|Estrato/i);

    // Ni el permiso sirve para ver, ni el enlace para pedir, ni uno vencido o alterado.
    expect((await post(consulta, { token: permiso })).status).toBe(410);
    expect((await post(enlace, { permiso: token })).status).toBe(410);
    expect((await post(consulta, { token: `${token}x` })).status).toBe(410);
    const id = (await (await getDb()).collection(COLECCION).findOne({ radicado }))!._id.toHexString();
    expect((await post(consulta, { token: firmarEnlace(id, "consulta", 30 / 1440, Date.now() - 31 * 60_000) })).status).toBe(410);
  });

  it("máximo 3 enlaces por hora, y dice la verdad si el correo falla", async () => {
    const otra = nuevaCol({ documento: "1030405061" });
    await enviar("col", otra);
    const { permiso } = (await enviar("col", otra)).cuerpo;
    await esperarSegundoPlano();
    usarNotificador({ activo: true, enviar: async () => ({ ok: false, error: "caído" }) });
    expect(await post(enlace, { permiso })).toMatchObject({ status: 503, cuerpo: { error: "correo" } });
    usarNotificador({ activo: true, enviar: async () => ({ ok: true, messageId: "m" }) });
    for (let i = 1; i < MAX_ENLACES_HORA; i++) expect((await post(enlace, { permiso })).status).toBe(200);
    expect(await post(enlace, { permiso })).toMatchObject({ status: 429, cuerpo: { error: "limite" } });
  });
});

describe("dos personas con el mismo correo", () => {
  it("cada una tiene su avance, y terminar una no detiene los recordatorios de la otra", async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    await guardar("familia@gmail.com", "Ana", { local: a });
    await guardar("familia@gmail.com", "Luis", { local: b });
    await guardar("familia@gmail.com", "Ana", { local: a, paso: "perfil" });
    const c = await borradores();
    expect((await c.indexes()).map((i) => i.name)).not.toContain("uno_por_correo");
    expect((await c.find().sort({ creadoEn: 1 }).toArray()).map((x) => [x.nombres, x.ultimoPaso])).toEqual([["Ana", "perfil"], ["Luis", "estudios"]]);

    const datos = nuevaUy({ nombres: "Ana", apellidos: "Prueba Díaz", correo: "familia@gmail.com", documento: cedulaUy(4_200_001) });
    expect((await enviar("uy", datos, { borrador: a })).status).toBe(201);
    await esperarSegundoPlano();
    expect(await c.findOne({ idLocal: a })).toMatchObject({ estado: "completado" });
    expect(await c.findOne({ idLocal: b })).toMatchObject({ estado: "incompleto" });
  });

  it("la misma persona en otro celular, o con el nombre más corto, sigue con un solo avance", async () => {
    await guardar("sola@gmail.com", "María José", { local: randomUUID() });
    await guardar("sola@gmail.com", "maria", { local: randomUUID() });
    await Promise.all([1, 2, 3].map(() => guardar("carrera@gmail.com", "Ana", { local: randomUUID() })));
    const c = await borradores();
    expect(await c.countDocuments({ correo: "sola@gmail.com" })).toBe(1);
    expect(await c.countDocuments({ correo: "carrera@gmail.com" })).toBe(1);
  });

  it("no querer recordatorios vale para todo el buzón, y hay un tope de personas por correo", async () => {
    await guardar("buzon@gmail.com", "Ana");
    const c = await borradores();
    const id = (await c.findOne({ correo: "buzon@gmail.com" }))!._id.toHexString();
    await post(baja, { token: firmarEnlace(id, "baja", 1) });
    for (const nombre of ["Luis", "Eva", "Juan", "Sara", "Pablo", "Inés", "Hugo"]) await guardar("buzon@gmail.com", nombre);
    expect(await c.countDocuments({ correo: "buzon@gmail.com" })).toBe(MAX_POR_CORREO);
    expect(await c.countDocuments({ correo: "buzon@gmail.com", noRecordar: true })).toBe(MAX_POR_CORREO);
  });

  it("compara nombres sin tildes ni partículas, y distingue hermanos", () => {
    expect(mismoNombre("JUAN gomez", "Juan Carlos Gómez de la Rosa")).toBe(true);
    expect(mismoNombre("María José Díaz", "María Paz Díaz")).toBe(false);
    expect(mismoNombre("Juan", "Juan Gómez")).toBe(false);
  });
});

describe("un solo correo por inscripción (opción del panel)", () => {
  const persona = (i: number, extra: Record<string, unknown> = {}) => nuevaUy({ documento: cedulaUy(4_300_000 + i), correo: "compartido@gmail.com", ...extra });

  it("apagada se comparte; encendida pide uno propio, también con envíos a la vez", async () => {
    await correoUnico("uy", false);
    expect((await enviar("uy", persona(1))).status).toBe(201);
    expect((await enviar("uy", persona(2))).status).toBe(201);
    await correoUnico("uy", true);
    const r = await enviar("uy", persona(3));
    expect(r).toMatchObject({ status: 400, cuerpo: { error: "datos_invalidos", paso: "personales", errores: { correo: expect.stringContaining("Escribí uno propio") } } });
    // Quien ya está inscrita ve eso, y no un problema con su correo.
    expect((await enviar("uy", persona(1))).cuerpo.error).toBe("duplicado");
    const par = await Promise.all([4, 5].map((i) => enviar("uy", persona(i, { correo: "nuevo@gmail.com" }))));
    expect(par.map((x) => x.status).sort()).toEqual([201, 400]);
    // El mismo envío repetido no es otro correo en uso.
    const idempotencia = randomUUID();
    const doble = await Promise.all([1, 2].map(() => enviar("uy", persona(6, { correo: "doble@gmail.com" }), { idempotencia })));
    expect(doble.map((x) => x.status).sort()).toEqual([200, 201]);
  });

  it("se cambia desde el panel sin tocar el estado, y queda en el historial", async () => {
    await correoUnico("uy", false);
    const actor = { id: "a".repeat(24), nombre: "Ana Prueba" };
    expect(await cambiarPais("uy", { modo: "abierta", correoUnico: true, version: 1 }, actor)).toEqual({ ok: true, cambio: "Correo por inscripción: Se puede compartir → Uno por inscripción." });
    // Cambiar solo una fecha conserva la opción.
    await cambiarPais("uy", { modo: "abierta", correoUnico: true, cierra: "2099-02-15T23:59", version: 2 }, actor);
    expect(await (await getDb()).collection(COL_PAISES).findOne({ pais: "uy" })).toMatchObject({ version: 3, programacion: { correoUnico: true } });
  });
});

describe("posibles duplicados", () => {
  let i = 0;
  const c = (extra: Partial<Candidata>): Candidata => {
    i++;
    return { id: String(i), pais: "col", radicado: `R${i}`, nombres: `Nombre${"abcdefghijklmnopqrstuvwxyz"[i % 26]}`, apellidos: "Prueba", fechaNacimiento: `2005-01-${10 + (i % 18)}`, correo: `c${i}@x.test`, whatsapp: `+57300${i}`, tipoDocumento: "cc", documento: `10${i}000`, creadoEn: new Date(i * 1000), ...extra };
  };

  it("agrupa por documento, nombre con fecha, correo o WhatsApp, y une lo que se conecta", () => {
    const suelta = c({});
    const a = c({ nombres: "Juan", apellidos: "Gómez", fechaNacimiento: "2006-05-05", correo: "j@x.test" });
    const b = c({ nombres: "JUAN CARLOS", apellidos: "Gomez Ruiz", fechaNacimiento: "2006-05-05", whatsapp: "+57999" });
    const d = c({ whatsapp: "+57999" });
    const e = c({ documento: "AB12", tipoDocumento: "pasaporte" });
    const f = c({ documento: "AB-12", tipoDocumento: "otro", pais: "pan" });
    const g = agruparDuplicados([suelta, a, b, d, e, f]);
    expect(g.map((x) => [x.motivos, x.inscripciones.map((y) => y.id)])).toEqual([
      [["documento"], [e.id, f.id]],
      [["nombre", "whatsapp"], [a.id, b.id, d.id]],
    ]);
  });

  it("solo compara los países que ve la persona, y aguanta 20.000 inscripciones", async () => {
    await enviar("uy", nuevaUy({ documento: cedulaUy(4_400_001), correo: "x@gmail.com" }));
    await enviar("col", nuevaCol({ documento: "1040506070", correo: "x@gmail.com" }));
    expect(await posiblesDuplicados({ paises: ["uy"], verSensibles: false })).toEqual([]);
    expect(await posiblesDuplicados({ paises: ["uy", "col"], verSensibles: false })).toMatchObject([{ motivos: ["correo"], inscripciones: [{}, {}] }]);
    const muchas = Array.from({ length: 20_000 }, (_, k) => c({ id: `m${k}`, correo: `m${k}@x.test`, whatsapp: `+5${k}`, documento: `D${k}`, fechaNacimiento: `200${k % 8}-0${1 + (k % 9)}-${10 + (k % 19)}`, nombres: `N${(k * 7919).toString(36).replace(/\d/g, "q")}`, apellidos: "Zz" }));
    const t = performance.now();
    agruparDuplicados(muchas);
    expect(performance.now() - t).toBeLessThan(10_000);
  });
});
