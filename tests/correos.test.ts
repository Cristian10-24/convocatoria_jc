// Correos por fase: textos, destinatarios, prueba obligatoria, tandas, pausa, reintentos y permisos. MongoDB en memoria y un
// correo simulado: aquí nunca sale un correo real.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as corregirRuta } from "@/app/api/admin/correos/corregir/route";
import { POST as envioRuta } from "@/app/api/admin/correos/envio/route";
import { POST as plantillaRuta } from "@/app/api/admin/correos/plantilla/route";
import { POST as pruebaRuta } from "@/app/api/admin/correos/prueba/route";
import { POST as login } from "@/app/api/auth/login/route";
import { fuenteCorreos } from "@/app/_datos/correos";
import { datosFicha } from "@/app/_datos/ficha";
import { fuenteFinal } from "@/app/_datos/final";
import { inscripciones, personas } from "@/app/_datos/personas";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario, verificarSesion, type UsuarioSesion } from "@/modules/auth/service";
import Envios from "@/modules/correos/components/Envios";
import Plantillas from "@/modules/correos/components/Plantillas";
import Preparar from "@/modules/correos/components/Preparar";
import Seguimiento from "@/modules/correos/components/Seguimiento";
import { leFalta, motivoDe } from "@/modules/correos/reglas";
import { COL_MENSAJES } from "@/modules/correos/repository";
import { listarEnvios, listarPlantillas, opcionesEnvio, prepararEnvio, TAMANO_TANDA, verSeguimiento } from "@/modules/correos/service";
import { panelVacio } from "@/modules/entrevistas/agenda";
import { configInicial, type Jornada } from "@/modules/entrevistas/config";
import { COL_AGENDA, COL_NOTAS, guardarAgenda, leerAgenda } from "@/modules/entrevistas/repository";
import { COL_FINAL, COL_RESULTADO, leerFinal } from "@/modules/final/repository";
import { cambiar, contexto as contextoFinal, huellaDe } from "@/modules/final/service";
import { COL_BORRADORES } from "@/modules/inscripcion/borradores/repository";
import { COLECCION, type Inscripcion } from "@/modules/inscripcion/repository";
import { COL_FASE1, COL_RESULTADOS } from "@/modules/seleccion/fase1/repository";
import { confirmar, decidir, guardarAjustes, simular, verFase1 } from "@/modules/seleccion/fase1/service";
import { COL_FASE2, COL_RESULTADOS2 } from "@/modules/seleccion/fase2/estado";
import { COL_PARTICIPANTES, pasarAFase } from "@/modules/seleccion/participantes";
import { reiniciarEntorno } from "@/shared/config/env";
import { FASES_INICIALES } from "@/shared/config/fases";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { COL_CORREOS_FASE } from "@/shared/correos/almacen";
import { armarCorreo, EJEMPLO, EXTRAS_EJEMPLO } from "@/shared/correos/armar";
import { ACCESO, clavesDe, errorTexto, fechaLimite, fraseRara, partes, textoInicial, type Clave } from "@/shared/correos/plantillas";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { usarNotificador, type Correo, type ResultadoEnvio } from "@/shared/notificaciones/notificador";
import { usarEsperaEnvio } from "@/shared/notificaciones/tanda";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const claves = FASES_INICIALES.flatMap((f) => clavesDe(f).map((clave) => ({ clave, fase: f })));
const inicial = (c: Clave) => textoInicial(FASES_INICIALES.find((f) => f.id === partes(c).fase)!, partes(c).grupo);

describe("Textos", () => {
  it("los iniciales son válidos, no se contradicen y quedan sin datos por llenar", () => {
    expect(claves).toHaveLength(20);
    for (const { clave, fase } of claves) {
      const t = textoInicial(fase, partes(clave).grupo), limite = fechaLimite(clave, FASES_INICIALES);
      expect([clave, errorTexto(clave, t), fraseRara(clave, t)]).toEqual([clave, null, null]);
      const c = armarCorreo(clave, t, { ...EJEMPLO, "fecha límite": limite ?? "X" }, { ...EXTRAS_EJEMPLO(clave, "https://ejemplo.org/x"), para: "a@b.co" });
      expect(`${c.asunto}${c.texto}`).not.toMatch(/[{}]|m\.\.|undefined/);
      expect(c.html).toContain("Fundación");
    }
    const nueva = { id: "x1", nombre: "Taller: día 1" };
    for (const g of ["si", "acu", "no", "rec"] as const) expect(errorTexto(`x1-${g}`, textoInicial(nueva, g))).toBeNull();
  });

  it("explica lo que está mal escrito", () => {
    const t = inicial("f1-no"), con = (x: object, c: Clave = "f1-no") => errorTexto(c, { ...inicial(c), ...x })?.mensaje;
    expect(con({ asunto: " " })).toBe("Escribe el asunto.");
    expect(con({ cuerpo: "Hola, {nombe}" })).toContain("{nombe} no es un dato de este correo");
    expect(con({ cuerpo: `${t.cuerpo} {usuario}` })).toContain("{usuario} no es un dato");
    expect(con({ cuerpo: "Hola {" })).toContain("llave");
    expect(con({ cuerpo: "Hola, {nombre}" }, ACCESO)).toContain("Falta {usuario}");
    expect(con({ asunto: "Tu clave: {contraseña}" }, ACCESO)).toContain("no van en el asunto");
    expect(con({ boton: "" }, ACCESO)).toContain("botón");
    expect(fraseRara("f1-no", { ...t, cuerpo: "¡Pasaste a la fase 2!" })).toBe("pasaste a la");
    expect(fraseRara("f1-si", { ...t, cuerpo: "Lo sentimos, no pasas" })).toBe("no pasas");
  });

  it("lo que escribió una persona nunca se interpreta", () => {
    const c = armarCorreo("f1-no", inicial("f1-no"), { nombre: '<img src=x onerror="1">{ciudad}', ciudad: "Cali" }, { para: "a@b.co" });
    expect(c.html).not.toContain("<img src=x");
    expect(c.html).toContain("&#60;img src=x");
    expect(c.texto).toContain("{ciudad}:");
    expect(armarCorreo("f1-rec", inicial("f1-rec"), { nombre: "" }, { para: "a@b.co" }).texto).toContain("Hola:");
  });

  it("cuándo se repite un correo y por qué no salió", () => {
    const dia = 86_400_000, r = (envios: number, hace: number, estado: "enviado" | "fallido" = "enviado") => ({ estado, envios, en: 100 * dia - hace * dia, lote: "l" });
    const falta = (x: Parameters<typeof leFalta>[0], g: "no" | "rec") => leFalta(x, g, 100 * dia);
    expect([falta(undefined, "no"), falta(r(1, 50), "no"), falta(r(1, 2), "rec"), falta(r(1, 3), "rec"), falta(r(2, 30), "rec"), falta(r(0, 9, "fallido"), "no")]).toEqual([true, false, false, true, false, false]);
    expect(["MessageRejected: Email address is not verified", "InvalidDomain", "TooManyRequests (429)", "TimeoutError"].map(motivoDe)).toEqual(["rechazo", "direccion", "limite", "servicio"]);
  });
});

// ---------- Con base de datos ----------
const env = process.env as Record<string, string | undefined>, CLAVE = "Temporal-de-prueba-1";
const TODO = { paises: PAISES }, ANA = { id: "a", nombre: "Ana" }, fuentes = { inscripciones, personas };
const DIA_F1 = Date.parse("2027-02-16T10:00:00-05:00");
let mongo: MongoMemoryServer, n = 0;
let admin: { cookie: string; u: UsuarioSesion }, coord: typeof admin;
let correos: Correo[] = [];
let responder: (c: Correo) => ResultadoEnvio = () => ({ ok: true, messageId: "m" });

const pedido = (cuerpo: object, cookie?: string, origin = "http://localhost") => new Request("http://localhost/api/x", {
  method: "POST", body: JSON.stringify(cuerpo), headers: { host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.72.0.${n++ % 250}`, ...(cookie ? { cookie } : {}) },
});
type Ruta = (r: Request) => Promise<Response>;
const llamar = async (ruta: Ruta, cuerpo: object, quien: typeof admin | null = admin, origin?: string) => { const r = await ruta(pedido(cuerpo, quien?.cookie, origin)); return { status: r.status, json: await r.json() }; };
async function sesion(rol: "admin" | "coordinador"): Promise<typeof admin> {
  const correo = `correos.${rol}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `correos.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  const cookie = /jc_sesion=[^;]*/.exec((await login(pedido({ usuario: correo, clave: CLAVE }))).headers.get("set-cookie") ?? "")![0];
  return { cookie, u: (await verificarSesion(cookie.slice("jc_sesion=".length)))! };
}
async function inscrita(extra: Partial<Inscripcion> = {}, pais: PaisSlug = "col"): Promise<Inscripcion & { _id: ObjectId }> {
  n++;
  const documento = String(1_020_000_000 + n);
  const doc = {
    _id: new ObjectId(), convocatoria: "jc-2027", pais, radicado: `JC27-CO-${String(n).padStart(8, "0")}`, nombres: "Luz", apellidos: "Marín", tipoDocumento: "cc", documento, claveDocumento: `cc:${documento}`, fechaNacimiento: "2004-05-05",
    correo: `luz${n}@ejemplo.org`, whatsapp: "+573000001000", telefonoAlterno: "+573000001001", direccion: "Calle 1 # 2-3", sede: { col: "bogota", ecu: "quito", pan: "panama", uy: "paysandu" }[pais], ciudad: "x", edad: 22, grado: "11",
    internet: true, genero: "x", poblaciones: [], ingresos: "x", alertas: [], origen: {}, creadoEn: new Date("2027-01-20T15:00:00Z"), versionAutorizacion: "v1", ...extra,
  } as unknown as Inscripcion & { _id: ObjectId };
  await (await getDb()).collection<Inscripcion>(COLECCION).insertOne(doc);
  return doc;
}
const id = (d: { _id: ObjectId }) => d._id.toHexString();
/** Simula y confirma la fase 1 con las reglas de verdad: pasan todas, menos las que se sacan a mano. */
async function confirmarFase1(noPasan: { _id: ObjectId }[]) {
  const revision = async () => (await verFase1(fuentes, TODO, DIA_F1)).vista.revision;
  const internet = { id: "k1", grupo: "debe" as const, pregunta: "internet", nombre: "Acceso a internet", condicion: { tipo: "opciones" as const, opciones: ["si"] }, puntos: 0, activo: true };
  expect(await guardarAjustes(fuentes, TODO, ANA, await revision(), { criterios: [internet], minimo: 0, estimado: {} })).toMatchObject({ ok: true });
  expect(await simular(fuentes, ANA, await revision())).toMatchObject({ ok: true });
  for (const d of noPasan) expect(await decidir(TODO, ANA, { inscripcion: id(d), pasa: false, motivo: "No vive en el país" })).toMatchObject({ ok: true });
  expect(await confirmar(fuentes, TODO, ANA, await revision(), new Date(DIA_F1))).toMatchObject({ ok: true });
}
/** `cuantas` personas que no pasan, con la fase 1 confirmada. */
async function noPasan(cuantas: number) {
  const gente = [];
  for (let i = 0; i < cuantas; i++) gente.push(await inscrita());
  await inscrita();
  await confirmarFase1(gente);
  return gente;
}
const ver = async (c: Clave) => (await verSeguimiento(fuenteCorreos(), c))!;
/** Con su usuario y contraseña cargados, y el correo que los lleva ya enviado. */
async function conAcceso({ _id }: { _id: ObjectId }) {
  const db = await getDb(), importacion = new ObjectId(), ahora = new Date(), de = { convocatoria: "jc-2027", importacion, inscripcion: _id.toHexString() };
  await db.collection("sel_importaciones").insertOne({ _id: importacion, convocatoria: "jc-2027", tipo: "accesos", numero: 1, estado: "aplicada", archivo: "x", personas: 1, fuera: 0, por: "x", usuarioId: "x", creadoEn: ahora });
  await db.collection("sel_accesos").insertOne({ ...de, cifrado: "x", huellaUsuario: "x" });
  await db.collection("sel_correos_acceso").insertOne({ ...de, estado: "enviado", lote: "x", envios: 1, enviadoEn: ahora, actualizadoEn: ahora });
}
const preparar = async (c: Clave) => (await prepararEnvio(fuenteCorreos(), c))!;
const probar = (clave: Clave, version = 0, quien = admin) => llamar(pruebaRuta, { clave, version }, quien);
const iniciar = (clave: Clave, cuantos: number, version = 0, quienes = "pendientes") => llamar(envioRuta, { accion: "iniciar", clave, version, quienes, cuantos });
const accion = (a: "tanda" | "pausar" | "reanudar", clave: Clave, lote: string) => llamar(envioRuta, { accion: a, clave, lote });
async function empezar(clave: Clave, cuantos: number): Promise<string> {
  expect((await probar(clave)).status).toBe(200);
  correos = [];
  const r = await iniciar(clave, cuantos);
  expect(r.status).toBe(200);
  return r.json.lote;
}
const auditoria = async (a: string) => (await (await getDb()).collection(COL_AUDITORIA).find({ accion: a }).toArray()).map((x) => x.detalle as string);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "correos", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48) });
  env.CONVOCATORIA_CONFIG = JSON.stringify(Object.fromEntries(PAISES.map((x) => [x, { estado: "cerrada" }])));
  reiniciarEntorno();
  usarEsperaEnvio(async () => {});
  [admin, coord] = [await sesion("admin"), await sesion("coordinador")];
}, 120_000);
beforeEach(async () => {
  correos = [];
  responder = () => ({ ok: true, messageId: "m" });
  usarNotificador({ activo: true, enviar: async (c) => { const r = responder(c); if (r.ok) correos.push(c); return r; } });
  const db = await getDb();
  await Promise.all([COLECCION, COL_BORRADORES, COL_MENSAJES, COL_CORREOS_FASE, COL_AUDITORIA, COL_FASE1, COL_RESULTADOS, COL_PARTICIPANTES, COL_FASE2, COL_AGENDA, COL_NOTAS, COL_FINAL, COL_RESULTADO, "rateLimits"].map((c) => db.collection(c).deleteMany({})));
});
afterAll(async () => {
  usarNotificador(undefined);
  usarEsperaEnvio(undefined);
  delete env.CONVOCATORIA_CONFIG;
  await cerrarDb();
  await mongo?.stop();
});

describe("A quién le llega", () => {
  it("antes de confirmar la fase no se sabe, y no se puede enviar", async () => {
    await inscrita();
    expect(await preparar("f1-no")).toMatchObject({ decidido: false, estado: "por_confirmar", cifras: { total: 0 } });
    expect((await probar("f1-no")).status).toBe(200);
    expect((await iniciar("f1-no", 1)).json.mensaje).toContain("Todavía no se sabe quién recibe");
    expect(await preparar("f3-si")).toMatchObject({ decidido: false, rutaFase: null });
    expect(await prepararEnvio(fuenteCorreos(), "f9-no")).toBeNull();
    expect(await prepararEnvio(fuenteCorreos(), "$ne")).toBeNull();
  });

  it("al acudiente solo se le escribe si la persona es menor, pasó y él tiene su propio correo", async () => {
    const acudiente = (correo: string) => ({ acudiente: { nombres: "Rosa", apellidos: "Díaz", relacion: "madre", telefono: "+573001112233", correo } });
    const joven = { fechaNacimiento: "2011-05-05", edad: 15 }, m = (x: object) => inscrita({ ...joven, ...x } as Partial<Inscripcion>);
    const rosa = await m(acudiente("rosa@ejemplo.org"));
    await m({});
    await m({ correo: "familia@ejemplo.org", ...acudiente("Familia@ejemplo.org") });
    await inscrita(acudiente("adulto@ejemplo.org") as Partial<Inscripcion>);
    await confirmarFase1([await m(acudiente("no@ejemplo.org"))]);
    // El correo a la familia dice que las instrucciones ya llegaron: espera al que lleva el usuario y la contraseña.
    const antes = await preparar("f1-acu");
    expect(antes).toMatchObject({ cifras: { pendientes: 0 }, bloqueo: { titulo: "Primero envía los accesos a las personas" } });
    expect(antes.fuera[0]).toMatchObject({ motivo: "La persona todavía no recibe su usuario y contraseña", total: 1 });
    expect((await iniciar("f1-acu", 1)).status).toBe(409);
    await conAcceso(rosa);
    const p = await preparar("f1-acu");
    expect(p.bloqueo).toBeNull();
    expect(p.cifras.pendientes).toBe(1);
    expect(p.fuera.map((f) => [f.motivo, f.total])).toEqual([["Mayores de edad: no se le escribe a su familia", 1], ["Sin correo del acudiente", 1], ["El acudiente usa el mismo correo que la persona", 1]]);
    expect(p.ciudades).toEqual([{ nombre: "Bogotá D.C.", pais: "col", reciben: 1, fuera: 3 }]);
    await accion("tanda", "f1-acu", await empezar("f1-acu", 1));
    expect(correos.map((c) => c.para)).toEqual(["rosa@ejemplo.org"]);
    expect(correos[0]!.texto).toContain("Hola, Rosa");
    expect(correos[0]!.asunto).toContain("Luz pasó a la fase 2");
  });

  it("quien no pasa no recibe el de quien pasa, y a quien pasa sin acceso no se le escribe todavía", async () => {
    const [no] = await noPasan(1), si = await preparar("f1-si");
    expect(si).toMatchObject({ cifras: { total: 0 }, fuera: [{ motivo: "Todavía sin usuario y contraseña de la prueba", total: 1 }] });
    expect(si.fuera[0]!.personas.map((p) => p.id)).not.toContain(id(no!));
    expect((await preparar("f1-no")).cifras).toEqual({ total: 1, enviados: 0, fallidos: 0, pendientes: 1 });
  });
});

describe("La cita de la entrevista", () => {
  it("va en el correo con el enlace de su panel; si cambia la hora, se le avisa otra vez", async () => {
    const [ana, uy, sinEnlace, sinHora] = [await inscrita(), await inscrita({}, "uy"), await inscrita(), await inscrita()], db = await getDb();
    expect(await preparar("f3-rec")).toMatchObject({ decidido: false });
    await db.collection(COL_FASE2).insertOne({ _id: "jc-2027" as never, revision: 1, confirmada: { lista: true, en: new Date(), por: "Ana" } });
    await pasarAFase(3, [ana, uy, sinEnlace, sinHora].map(id));
    const c = configInicial(FASES_INICIALES[2]), jornada = (n: number, pais: PaisSlug, horario: "m" | "t", hora: string, quien: (typeof ana)[], enlaces: string[]): Jornada => ({
      n, codigo: `G${n}`, pais, ciudades: [], dia: "2027-02-25", horario, hora, publico: "mix", paneles: enlaces.map((enlace, p) => ({ ...panelVacio(c), enlace, turnos: [quien[p] ? [id(quien[p]!)] : [], ...Array.from({ length: c.tur - 1 }, () => [])] })),
    });
    const agenda = async (hora: string) => { const a = await leerAgenda(); expect(await guardarAgenda({ ...a, config: c, jornadas: [jornada(1, "col", "m", hora, [ana, sinEnlace], ["https://video.ejemplo/a", ""]), jornada(2, "uy", "t", "08:45", [uy], ["https://video.ejemplo/a"])], ultimo: 2 }, "Ana", new Date())).toBe(true); };
    await agenda("08:25");
    const p = await preparar("f3-rec");
    expect(p).toMatchObject({ decidido: true, cifras: { pendientes: 2 }, rutaFase: "/admin/seleccion/entrevistas" });
    expect(p.fuera.map((f) => [f.motivo, f.total])).toEqual([["Su panel todavía no tiene enlace de videollamada", 1], ["Todavía sin turno", 1]]);
    await accion("tanda", "f3-rec", await empezar("f3-rec", 2));
    const de = (correo: string) => correos.filter((c) => c.para === correo).map((c) => c.texto.replace(/\u00a0/g, " "));
    expect(de(ana.correo)[0]).toContain("jueves 25 de febrero a las 8:20 a. m. (hora de Colombia)");
    expect(de(ana.correo)[0]).toContain("Entrar a la entrevista: https://video.ejemplo/a");
    expect(de(uy.correo)[0]).toContain("a las 10:40 a. m. (hora de Uruguay; 8:40 a. m. en Colombia)");
    expect((await preparar("f3-rec")).cifras.pendientes).toBe(0);
    await agenda("09:05");
    expect((await preparar("f3-rec")).cifras.pendientes).toBe(1);
    const r = await iniciar("f3-rec", 1);
    await accion("tanda", "f3-rec", r.json.lote);
    expect(de(ana.correo)).toHaveLength(2);
    expect(de(ana.correo)[1]).toContain("9:00 a. m.");
    expect(errorTexto("f3-rec", { ...inicial("f3-rec"), cuerpo: "Hola" })?.mensaje).toContain("Falta {cita}");
  });
});

describe("Resultado final", () => {
  it("solo sale de ciudades confirmadas: con cupo, su acudiente y quien no llegó a la nota mínima; en lista de espera, nada", async () => {
    const db = await getDb(), menor = { fechaNacimiento: "2011-05-05", acudiente: { nombres: "Rosa", apellidos: "Marín", correo: "rosa@ejemplo.org", telefono: "+573000001002", relacion: "madre" } } as Partial<Inscripcion>;
    const [cupo, espera, bajo, falto, quito] = [await inscrita({ promedio: 5, ...menor }), await inscrita({ promedio: 3 }), await inscrita({ promedio: 5 }), await inscrita(), await inscrita({ promedio: 9 }, "ecu")] as [Inscripcion & { _id: ObjectId }, Inscripcion & { _id: ObjectId }, Inscripcion & { _id: ObjectId }, Inscripcion & { _id: ObjectId }, Inscripcion & { _id: ObjectId }], todos = [cupo, espera, bajo, falto, quito];
    await confirmarFase1([]);
    const simulacion = new ObjectId(), regla = { minimo: 0, ciudades: {} };
    await db.collection(COL_FASE2).insertOne({ _id: "jc-2027" as never, revision: 1, version: 1, regla, decisiones: [], simulacion: { id: simulacion, version: 1, regla }, confirmada: { lista: true, en: new Date(), por: "Ana" } });
    await db.collection(COL_RESULTADOS2).insertMany(todos.map((x) => ({ simulacion, inscripcion: id(x), pais: x.pais, lugar: x === quito ? "ecu|quito" : "col|bogota", puntos: 80, completa: true, motivos: [], pasa: true })));
    await pasarAFase(3, todos.map(id));
    const c = configInicial(FASES_INICIALES[2]), a = await leerAgenda(), jornada = (n: number, dia: string, turnos: string[][]): Jornada => ({
      n, codigo: `G${n}BOG`, pais: "col", ciudades: ["col|bogota"], dia, horario: "m", hora: c.m, publico: "mix", paneles: [{ ...panelVacio(c), turnos: Array.from({ length: c.tur }, (_, k) => turnos[k] ?? []) }] });
    // Cupo faltó a la primera jornada y se reprogramó: vale la segunda.
    expect(await guardarAgenda({ ...a, config: { ...c, dias: ["2026-01-05", "2026-01-06"] }, jornadas: [jornada(1, "2026-01-05", [[id(cupo)]]), jornada(2, "2026-01-06", [todos.slice(0, 4).map(id), [id(quito)]])], ultimo: 2 }, "Ana", new Date())).toBe(true);
    const nota = (n: number, x: typeof cupo, puesto: "cap" | "j1" | "j2" | "sop", v: number, pre = "", mas = {}) => ({ convocatoria: "jc-2027", jornada: n, panel: 0, persona: id(x), puesto, p1: v, p2: v, p3: v, com: "", dis: "", pre, cambios: [], ...mas });
    const poner = (l: object[]) => db.collection(COL_NOTAS).insertMany(l), califican = [cupo, espera, bajo, quito], notas = (puesto: "cap" | "j1" | "j2") => califican.map((x) => nota(2, x, puesto, x === bajo ? 2 : 4));
    const gente = async () => (await fuenteFinal.gente())!;
    await poner([nota(1, cupo, "sop", 0, "no"), nota(2, falto, "sop", 0, "no"), ...notas("cap"), ...notas("j1")]);
    expect((await gente()).candidatos.map((x) => x.entrevista)).toEqual([null, null, null, null]);
    await poner(notas("j2"));
    const una = { jornada: 2, persona: id(espera), puesto: "cap" }, cambios = [{ id: "x1", campo: "p1", de: 4, a: 5, por: "a".repeat(24), nombre: "Ana", en: new Date(), pendiente: "otro" }];
    await db.collection(COL_NOTAS).updateOne(una, { $set: { cambios } });
    expect((await gente()).candidatos.find((x) => x.id === id(espera))?.entrevista).toBeNull();
    await db.collection(COL_NOTAS).updateOne(una, { $set: { cambios: [] } });
    await poner([nota(2, bajo, "sop", 0, "no")]);
    expect((await gente()).candidatos.find((x) => x.id === id(bajo))?.entrevista).toBeNull();
    await db.collection(COL_NOTAS).deleteOne({ persona: id(bajo), puesto: "sop" });
    const g = await gente(), de = (x: typeof cupo) => g.candidatos.find((y) => y.id === id(x));
    expect(g.sinEntrevista).toEqual({ "col|bogota": 1 });
    expect([de(cupo), de(espera), de(bajo), de(falto)]).toMatchObject([{ nota: 100, prueba: null, entrevista: 4, lugar: "col|bogota" }, { nota: 50 }, { entrevista: 2 }, undefined].map((x) => x as never));

    const fases = { ...fuenteFinal, fases: async () => ({}) }, alcance = { ...TODO, verSensibles: true }, jefe = { gestiona: true, reabre: true }, hacer = async (x: object) => cambiar(fases, alcance, jefe, ANA, { revision: (await leerFinal()).revision, ...x } as never);
    expect(await hacer({ accion: "cupos", lugar: "col|bogota", valor: { q: 1, muj: 0, nb: 0, col: 0, bac: 0 } })).toMatchObject({ ok: true });
    expect(await preparar("f4-si")).toMatchObject({ decidido: false, rutaFase: "/admin/seleccion/final" });
    const bogota = (await contextoFinal(fases)).ciudades.filter((x) => x.lugar.id === "col|bogota");
    expect(await hacer({ accion: "confirmar", lugares: ["col|bogota"], huella: huellaDe(bogota) })).toMatchObject({ ok: true });
    for (const [clave, para] of [["f4-si", cupo.correo], ["f4-acu", "rosa@ejemplo.org"], ["f3-no", bajo.correo]] as const) {
      expect(await preparar(clave)).toMatchObject({ decidido: true, cifras: { pendientes: 1 } });
      expect(await hacer({ accion: "reabrir", lugar: "col|bogota", motivo: "Un motivo cualquiera" })).toMatchObject({ ok: clave === "f4-si" });
      if (clave === "f4-si") expect(await hacer({ accion: "confirmar", lugares: ["col|bogota"], huella: huellaDe(bogota) })).toMatchObject({ ok: true });
      await accion("tanda", clave, await empezar(clave, 1));
      expect(correos.map((c) => c.para)).toEqual([para]);
    }
    // Contratos: al reabrir y confirmar, la lista de espera sigue esperando hasta que todos firmen.
    expect(await preparar("f4-no")).toMatchObject({ decidido: true, cifras: { pendientes: 0 }, fuera: [{ motivo: "En su ciudad todavía hay contratos por firmar", total: 1 }] });
    const paso = async (x: typeof cupo) => { const f = await datosFicha(admin.u, x); return [f.pasos.slice(3).map((y) => y.resultado), f.fuera?.fase ?? null]; };
    expect(await paso(cupo)).toEqual([["Pasa", "Con cupo", expect.any(String)], null]);
    expect(await paso(espera)).toEqual([["Pasa", "En lista de espera", expect.any(String)], null]);
    expect(await paso(bajo)).toEqual([["No pasa", "No llegó a esta fase", "No llegó a esta fase"], "las entrevistas"]);
    expect((await paso(quito))[0]).not.toContain("Con cupo");
  });
});

describe("Prueba y confirmación", () => {
  it("la prueba es obligatoria, llega solo a quien la pide, y vale solo para ese texto", async () => {
    await noPasan(2);
    expect((await iniciar("f1-no", 2)).status).toBe(409);
    expect((await probar("f1-no")).status).toBe(200);
    expect(correos.map((c) => [c.para, c.asunto])).toEqual([["correos.admin@tocaunavida.org", "[Prueba] Resultado de tu inscripción en Jóvenes creaTIvos 2027"]]);
    expect(correos[0]!.texto).toContain("Hola, Lucía:");
    const t = { ...inicial("f1-no"), asunto: "Otro asunto" };
    expect((await llamar(plantillaRuta, { clave: "f1-no", version: 0, texto: t })).json).toMatchObject({ version: 1 });
    expect((await preparar("f1-no")).prueba).toMatchObject({ vigente: false });
    expect((await iniciar("f1-no", 2, 1)).json.mensaje).toContain("cambió después de la última prueba");
    expect((await probar("f1-no", 0)).status).toBe(409);
    expect((await probar("f1-no", 1)).status).toBe(200);
    expect((await iniciar("f1-no", 2, 1)).status).toBe(200);
  });

  it("si la lista cambió desde que se revisó, no envía", async () => {
    await noPasan(2);
    await probar("f1-no");
    const r = await iniciar("f1-no", 3);
    expect(r).toMatchObject({ status: 409, json: { mensaje: "La lista cambió: ahora son 2 personas. Revísala y confirma otra vez." } });
    expect((await ver("f1-no")).lote).toBeNull();
  });

  it("si la prueba no sale o falta la configuración, lo dice", async () => {
    responder = () => ({ ok: false, error: "TimeoutError" });
    expect((await probar("f1-no")).status).toBe(503);
    expect((await preparar("f1-no")).prueba).toBeNull();
    usarNotificador({ activo: false, enviar: async () => ({ ok: false, error: "" }) });
    expect((await probar("f1-no")).status).toBe(503);
  });

  it("dos personas editando: la segunda no pisa a la primera; lo inválido no se guarda", async () => {
    const t = inicial("f1-no"), guarda = (x: object, version = 0) => llamar(plantillaRuta, { clave: "f1-no", version, texto: { ...t, ...x } });
    expect((await guarda({})).json.aviso).toBe("La plantilla quedó igual.");
    const r = await Promise.all([guarda({ asunto: "Uno" }), guarda({ asunto: "Dos" })]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await guarda({ cuerpo: "{clave}" }, 1)).toMatchObject({ status: 400, json: { errores: { cuerpo: expect.stringContaining("{clave}") } } });
    expect(await auditoria("correos_plantilla")).toEqual(["Fase 1, no pasan"]);
  });
});

describe("Envío por tandas", () => {
  it("cada persona lo recibe una vez, aunque haya dos páginas abiertas o se pida de nuevo", async () => {
    const gente = await noPasan(12), lote = await empezar("f1-no", 12);
    const r = await Promise.all([1, 2, 3].map(() => accion("tanda", "f1-no", lote)));
    expect(r.filter((x) => x.json.enviados === 12)).toHaveLength(1);
    expect(correos.map((c) => c.para).sort()).toEqual(gente.map((g) => g.correo).sort());
    expect((await accion("tanda", "f1-no", lote)).json).toMatchObject({ estado: "terminado", enviados: 0 });
    expect(await ver("f1-no")).toMatchObject({ estado: "enviado", cifras: { total: 12, enviados: 12, fallidos: 0, pendientes: 0 }, tandas: [{ n: 1, enviados: 12, fallidos: 0 }] });
    expect((await iniciar("f1-no", 12)).status).toBe(409);
    expect(correos).toHaveLength(12);
    // El registro no guarda la dirección ni el texto.
    const guardado = JSON.stringify(await (await getDb()).collection(COL_MENSAJES).find().toArray());
    expect(guardado).not.toMatch(/@ejemplo|Luz|Gracias/);
  }, 30_000);

  it("en pausa no sale nada; al reanudar sigue con quienes faltan y con el texto que se probó", async () => {
    await noPasan(3);
    const lote = await empezar("f1-no", 3);
    expect((await accion("pausar", "f1-no", lote)).status).toBe(200);
    expect((await accion("tanda", "f1-no", lote)).json).toMatchObject({ estado: "pausado", enviados: 0 });
    expect(correos).toHaveLength(0);
    expect((await llamar(plantillaRuta, { clave: "f1-no", version: 0, texto: { ...inicial("f1-no"), asunto: "Cambiado" } })).status).toBe(200);
    expect((await accion("reanudar", "f1-no", lote)).status).toBe(200);
    expect((await accion("tanda", "f1-no", lote)).json).toMatchObject({ estado: "terminado", enviados: 3 });
    expect(new Set(correos.map((c) => c.asunto))).toEqual(new Set([inicial("f1-no").asunto]));
    expect((await accion("tanda", "f1-no", randomUUID())).status).toBe(409);
    expect((await accion("reanudar", "f1-no", lote)).status).toBe(409);
  });

  it("al pausar con una tanda en marcha, se detiene a los pocos correos", async () => {
    await noPasan(60);
    const lote = await empezar("f1-no", 60);
    responder = () => ({ ok: true, messageId: "m" });
    usarNotificador({ activo: true, enviar: async (c) => { correos.push(c); if (correos.length === 5) await accion("pausar", "f1-no", lote); return { ok: true, messageId: "m" }; } });
    expect((await accion("tanda", "f1-no", lote)).json).toMatchObject({ estado: "pausado" });
    expect(correos.length).toBeLessThan(40);
    const s = await ver("f1-no");
    expect(s).toMatchObject({ estado: "pausado", cifras: { enviados: correos.length } });
    await accion("reanudar", "f1-no", lote);
    expect((await accion("tanda", "f1-no", lote)).json.estado).toBe("terminado");
    expect(new Set(correos.map((c) => c.para)).size).toBe(60);
    expect(correos).toHaveLength(60);
  }, 60_000);

  it("si nadie tiene la página abierta, se muestra en pausa y se puede retomar", async () => {
    await noPasan(1);
    const lote = await empezar("f1-no", 1);
    await (await getDb()).collection(COL_CORREOS_FASE).updateOne({ clave: "f1-no" }, { $set: { "envio.actividadEn": new Date(Date.now() - 11 * 60_000) } });
    expect((await ver("f1-no")).estado).toBe("pausado");
    expect((await accion("reanudar", "f1-no", lote)).status).toBe(200);
    expect((await ver("f1-no")).estado).toBe("enviando");
  });

  it("si el servicio falla, se detiene solo en vez de seguir con todos", async () => {
    await noPasan(40);
    const lote = await empezar("f1-no", 40);
    responder = () => ({ ok: false, error: "TimeoutError" });
    const r = (await accion("tanda", "f1-no", lote)).json;
    expect(r).toMatchObject({ estado: "pausado", detenido: true, enviados: 0 });
    expect(r.fallidos).toBeLessThan(25);
    responder = () => ({ ok: true, messageId: "m" });
    await accion("reanudar", "f1-no", lote);
    expect((await accion("tanda", "f1-no", lote)).json).toMatchObject({ estado: "terminado", enviados: 40 - r.fallidos });
    const s = await ver("f1-no");
    expect(s.reintentables).toBe(r.fallidos);
    const otra = await iniciar("f1-no", s.reintentables, 0, "fallidos");
    expect((await accion("tanda", "f1-no", otra.json.lote)).json).toMatchObject({ estado: "terminado", enviados: s.reintentables });
    expect(new Set(correos.map((c) => c.para)).size).toBe(40);
    expect(correos).toHaveLength(40);
  }, 60_000);

  it("una dirección mala no se reintenta hasta corregirla; al corregirla cambia también la inscripción", async () => {
    const [a, b] = await noPasan(2), lote = await empezar("f1-no", 2);
    responder = (c) => (c.para === a!.correo ? { ok: false, error: "BadRequestException: Invalid email address" } : { ok: true, messageId: "m" });
    await accion("tanda", "f1-no", lote);
    expect(await ver("f1-no")).toMatchObject({ reintentables: 0, noSalieron: [{ id: id(a!), motivo: "direccion", corregir: true }] });
    expect((await iniciar("f1-no", 1, 0, "fallidos")).status).toBe(409);
    const corrige = (x: object, quien = admin) => llamar(corregirRuta, { clave: "f1-no", id: id(a!), correo: "buena@ejemplo.org", ...x }, quien);
    expect((await corrige({}, coord)).status).toBe(403);
    expect((await corrige({ correo: "mala" })).status).toBe(400);
    expect((await corrige({ correo: a!.correo })).status).toBe(400);
    expect((await corrige({ id: id(b!) })).status).toBe(404);
    expect((await corrige({})).status).toBe(200);
    expect(await (await getDb()).collection(COLECCION).findOne({ _id: a!._id })).toMatchObject({ correo: "buena@ejemplo.org", cambios: [{ campo: "correo", antes: a!.correo }] });
    const otra = await iniciar("f1-no", 1, 0, "fallidos");
    await accion("tanda", "f1-no", otra.json.lote);
    expect(correos.at(-1)!.para).toBe("buena@ejemplo.org");
    expect((await ver("f1-no")).cifras).toEqual({ total: 2, enviados: 2, fallidos: 0, pendientes: 0 });
    expect(await auditoria("correos_corregido")).toEqual([a!.radicado]);
  });
});

describe("Inscripciones sin terminar", () => {
  const borrador = async (correo: string, extra: object = {}) => {
    const _id = new ObjectId(), viejo = new Date(Date.now() - 48 * 3_600_000);
    await (await getDb()).collection(COL_BORRADORES).insertOne({ _id, convocatoria: "jc-2027", pais: "uy", correo, estado: "incompleto", nombres: "Eva", sede: "paysandu", paso: "estudios", creadoEn: viejo, actualizadoEn: viejo, ultimaActividad: viejo, recordatoriosEnviados: 0, ...extra });
    return _id;
  };
  it("dos recordatorios como máximo, con tres días entre ellos, y ninguno a quien pidió no recibirlos", async () => {
    env.CONVOCATORIA_CONFIG = JSON.stringify({ ...Object.fromEntries(PAISES.map((x) => [x, { estado: "cerrada" }])), uy: { estado: "abierta", cierra: "2099-12-18" } });
    reiniciarEntorno();
    try {
      const _id = await borrador("eva@ejemplo.org"), base = (await getDb()).collection(COL_BORRADORES);
      await borrador("baja@ejemplo.org", { noRecordar: true });
      await borrador("reciente@ejemplo.org", { ultimaActividad: new Date() });
      expect((await preparar("f1-rec")).fuera.map((f) => f.total)).toEqual([1, 1]);
      await accion("tanda", "f1-rec", await empezar("f1-rec", 1));
      expect(correos.map((c) => c.para)).toEqual(["eva@ejemplo.org"]);
      expect(correos[0]!.texto).toMatch(/18 dic 2099[\s\S]*Terminar mi inscripción: https/);
      expect((await preparar("f1-rec")).cifras.pendientes).toBe(0);
      const haceDias = (d: number) => base.updateOne({ _id }, { $set: { "recordatorios.$[].enviadoEn": new Date(Date.now() - d * 86_400_000), primerRecordatorioEn: new Date(Date.now() - d * 86_400_000) } });
      await haceDias(4);
      expect((await preparar("f1-rec")).cifras.pendientes).toBe(1);
      const r = await iniciar("f1-rec", 1);
      await accion("tanda", "f1-rec", r.json.lote);
      expect(correos).toHaveLength(2);
      await haceDias(9);
      expect((await preparar("f1-rec")).cifras.pendientes).toBe(0);
    } finally {
      env.CONVOCATORIA_CONFIG = JSON.stringify(Object.fromEntries(PAISES.map((x) => [x, { estado: "cerrada" }])));
      reiniciarEntorno();
    }
  });
});

describe("Permisos y pantallas", () => {
  it("solo Administración, desde el mismo sitio, y queda constancia sin datos personales", async () => {
    const gente = await noPasan(1), cuerpos: [Ruta, object][] = [
      [plantillaRuta, { clave: "f1-no", version: 0, texto: inicial("f1-no") }], [pruebaRuta, { clave: "f1-no", version: 0 }],
      [envioRuta, { accion: "iniciar", clave: "f1-no", version: 0, quienes: "pendientes", cuantos: 1 }], [corregirRuta, { clave: "f1-no", id: id(gente[0]!), correo: "x@y.org" }],
    ];
    for (const [ruta, c] of cuerpos) {
      expect((await llamar(ruta, c, coord)).status).toBe(403);
      expect((await llamar(ruta, c, null)).status).toBe(401);
      expect((await llamar(ruta, c, admin, "https://otro.org")).status).toBe(403);
      expect((await llamar(ruta, { ...c, clave: { $ne: "" } })).status).toBe(400);
    }
    expect(correos).toHaveLength(0);
    expect((await auditoria("correos_denegado")).sort()).toEqual(["corregir", "envio", "plantilla", "prueba"]);
    const lote = await empezar("f1-no", 1);
    await accion("pausar", "f1-no", lote);
    expect(await auditoria("correos_envio")).toEqual(["Empezó: Fase 1, no pasan, 1 persona", "Pausó: Fase 1, no pasan"]);
    expect(await auditoria("correos_prueba")).toEqual(["Fase 1, no pasan"]);
  });

  it("las pantallas dicen lo que hay, y la ficha muestra el correo de su fase", async () => {
    const [a] = await noPasan(1), lote = await empezar("f1-no", 1), html = renderToStaticMarkup;
    responder = () => ({ ok: false, error: "BadRequestException: Invalid email address" });
    await accion("tanda", "f1-no", lote);
    const envios = html(createElement(Envios, await listarEnvios(fuenteCorreos())));
    for (const t of ["Preparar envío", "Fase 1: ", "Más adelante: Fase 2", "Ver los 1 correos que no salieron"]) expect(envios).toContain(t);
    expect(html(createElement(Plantillas, { fases: await listarPlantillas() }))).toContain("Texto genérico");
    const s = html(createElement(Seguimiento, { d: await ver("f1-no") }));
    for (const t of ["La dirección no es válida", "Falta corregir", a!.correo]) expect(s).toContain(t);
    expect(html(createElement(Preparar, { d: await preparar("f1-no"), opciones: await opcionesEnvio(), miCorreo: "x", tanda: TAMANO_TANDA }))).toContain("No queda nadie por recibir este correo");
    const doc = (await (await getDb()).collection<Inscripcion>(COLECCION).findOne({ _id: a!._id }))!;
    expect(JSON.stringify(await datosFicha(admin.u, doc))).toContain("Fase 1, no pasan");
  });
});
