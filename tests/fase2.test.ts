// Fase 2 de la selección: accesos por correo (con un correo simulado), página del postulante, resultados de la prueba,
// valoración de las respuestas, simulación y confirmación. MongoDB en memoria. Todos los datos son falsos.
import ExcelJS from "exceljs";
import { ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fuentesFase2 as fuentes } from "@/app/_datos/fase2panel";
import { POST as subirAccesos } from "@/app/api/admin/seleccion/accesos/route";
import { POST as enviarUno } from "@/app/api/admin/seleccion/accesos/[id]/correo/route";
import { POST as enviarLote } from "@/app/api/admin/seleccion/accesos/correo/route";
import { POST as subir } from "@/app/api/admin/seleccion/fase-2/cargas/[tipo]/route";
import { POST as deshacer } from "@/app/api/admin/seleccion/fase-2/cargas/[tipo]/deshacer/route";
import { POST as confirmarRuta } from "@/app/api/admin/seleccion/fase-2/confirmar/route";
import { POST as decisionRuta } from "@/app/api/admin/seleccion/fase-2/decision/route";
import { GET as exportar } from "@/app/api/admin/seleccion/fase-2/exportar/route";
import { GET as persona } from "@/app/api/admin/seleccion/fase-2/persona/[id]/route";
import { PUT as reglaRuta } from "@/app/api/admin/seleccion/fase-2/regla/route";
import { GET as bajarRespuestas } from "@/app/api/admin/seleccion/fase-2/respuestas/route";
import { POST as simularRuta } from "@/app/api/admin/seleccion/fase-2/simular/route";
import { POST as valoracionRuta } from "@/app/api/admin/seleccion/fase-2/valoracion/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as abrir } from "@/app/api/fase-2/abrir/route";
import { POST as accesosRuta } from "@/app/api/fase-2/accesos/route";
import { POST as enlaceRuta } from "@/app/api/fase-2/enlace/route";
import { POST as estadoRuta } from "@/app/api/fase-2/estado/route";
import { POST as respuestasRuta } from "@/app/api/fase-2/respuestas/route";
import PaginaFase2, { metadata } from "@/app/fase-2/page";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import { COL_DUPLICADOS, guardarDecision } from "@/modules/inscripcion/panel/decisiones";
import { COLECCION } from "@/modules/inscripcion/repository";
import { leerFiltrosAccesos } from "@/modules/seleccion/accesos/filtros";
import { COL_ACCESOS, COL_IMPORTACIONES, COL_PUNTAJES, COL_VALORACIONES } from "@/modules/seleccion/cargas";
import Fase2 from "@/modules/seleccion/components/Fase2";
import type { EstadoFase2 } from "@/modules/seleccion/fase2/api";
import { correoEnmascarado, momentoFase2, quedan, usarPreguntas } from "@/modules/seleccion/fase2/config";
import { verFase2 } from "@/modules/seleccion/fase2/postulante";
import { enlacePagina, firmarPagina, usarEsperaEnvio } from "@/modules/seleccion/fase2/envio";
import { anotarDatos, COL_FASE2, COL_RESULTADOS2, leerFase2 } from "@/modules/seleccion/fase2/estado";
import { leerFiltrosFase2 } from "@/modules/seleccion/fase2/filtros";
import { evaluar, textoMotivos, textoRegla, type Regla } from "@/modules/seleccion/fase2/regla";
import { COL_CORREOS_ACCESO, COL_TAREAS } from "@/modules/seleccion/fase2/repository";
import { leerCumple, leerPuntaje } from "@/modules/seleccion/fase2/revisar";
import { confirmarFase2, decidirFase2, guardarRegla, listarPreguntas, listarResultado2, listarSeguimiento, resumirFase2, revisarPersona, simularFase2, verFase2Panel, verPersonaFase2 } from "@/modules/seleccion/fase2/service";
import { COL_VALORACIONES_MANO } from "@/modules/seleccion/fase2/valoraciones";
import * as participantes from "@/modules/seleccion/participantes";
import { reiniciarEntorno } from "@/shared/config/env";
import { FASES_INICIALES, hoyBogota, sumarDias } from "@/shared/config/fases";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { COL_FASES, type DocFases } from "@/shared/convocatoria/fases";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { usarNotificador, type Correo, type ResultadoEnvio } from "@/shared/notificaciones/notificador";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const env = process.env as Record<string, string | undefined>;
const CLAVE = "Temporal-de-prueba-1", BASE = "http://localhost/api", URL_PRUEBA = "https://prueba.ejemplo.org/entrar";
const TODO = { paises: PAISES }, SOLO_UY = { paises: ["uy"] as PaisSlug[] }, ANA = { id: "a", nombre: "Ana" };
const HORA = 3_600_000;
const LARGA = "Me gusta programar y quiero aprender a construir cosas que le sirvan a mi barrio, por eso me inscribí en esta convocatoria.";
const REGLA: Regla = { minimo: 60, cumplir: true, ciudades: {} };
let mongo: MongoMemoryServer, n = 0;
let admin = "", coordinador = "", consulta = "";
let correos: Correo[] = [];
let responderCorreo: (c: Correo) => ResultadoEnvio = () => ({ ok: true, messageId: "m" });

type Quien = { id: string; radicado: string; correo: string; pais: PaisSlug };
async function inscrita(pais: PaisSlug = "col", extra: Record<string, unknown> = {}): Promise<Quien> {
  n++;
  const _id = new ObjectId(), radicado = `JC27-CO-${String(n).padStart(8, "0")}`, correo = `persona${n}@ejemplo.org`, id = _id.toHexString();
  await (await getDb()).collection(COLECCION).insertOne({
    _id, convocatoria: "jc-2027", pais, radicado, nombres: `Nombre${n}`, apellidos: "Apellido", fechaNacimiento: "2006-05-05", correo, whatsapp: "+573000001000",
    tipoDocumento: "cc", documento: String(7_000_000 + n), sede: { col: "bogota", ecu: "quito", pan: "panama", uy: "paysandu" }[pais], ciudad: "x", edad: 20, alertas: [], creadoEn: new Date(),
    genero: "secreto-genero", poblaciones: ["secreto-poblacion"], ...extra,
  });
  await participantes.pasarAFase(2, [id]);
  return { id, radicado, correo: (extra.correo as string) ?? correo, pais };
}
/** Pone la fase 2 desde hace `desde` días hasta dentro de `hasta`. */
async function fechas(desde: number, hasta: number) {
  const hoy = hoyBogota(Date.now());
  const fases = FASES_INICIALES.map((f) => (f.id === "f2" ? { ...f, inicio: sumarDias(hoy, desde), fin: sumarDias(hoy, hasta) } : f));
  await (await getDb()).collection<DocFases>(COL_FASES).updateOne({ _id: "jc-2027" }, { $set: { fases, version: 1, historial: [] } }, { upsert: true });
}
const ENCURSO = () => fechas(-2, 3), TERMINADA = () => fechas(-5, -1);

const cabeceras = (cookie?: string, origin = "http://localhost") => ({ host: "localhost", origin, "x-real-ip": `10.64.0.${n++ % 250}`, ...(cookie ? { cookie } : {}) });
const pedido = (ruta: string, metodo: string, cuerpo: object, cookie?: string, origin?: string) => new Request(`${BASE}/${ruta}`, { method: metodo, body: JSON.stringify(cuerpo), headers: { ...cabeceras(cookie, origin), "content-type": "application/json" } });
async function sesionDe(rol: "admin" | "coordinador" | "lector") {
  const correo = `fase2.${rol}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `fase2.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  const res = await login(pedido("auth/login", "POST", { usuario: correo, clave: CLAVE }));
  return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
}
function forma(contenido: string | Buffer, campos: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  f.set("archivo", new File([typeof contenido === "string" ? contenido : new Uint8Array(contenido)], "archivo.csv"));
  return f;
}
const csv = (cabeza: string, filas: string[][]) => `${cabeza}\r\n${filas.map((f) => f.join(";")).join("\r\n")}\r\n`;

/** Importa accesos: el usuario es «u-<número de inscripción>» y la contraseña, «clave-<número>». */
async function darAcceso(gente: Quien[], ya = "dejar", marca = "") {
  const t = csv("Número de inscripción;Usuario;Contraseña;Enlace", gente.map((q) => [q.radicado, `u${marca}-${q.radicado}`, `clave${marca}-${q.radicado}`, URL_PRUEBA]));
  const campos = { relacion: JSON.stringify({ numero: 0, usuario: 1, clave: 2, enlace: 3 }), ya };
  const mandar = async (x: Record<string, string>) => (await subirAccesos(new Request(`${BASE}/x`, { method: "POST", body: forma(t, x), headers: cabeceras(admin) }))).json();
  const { huella } = await mandar({ paso: "revisar", ...campos });
  expect(await mandar({ paso: "importar", ...campos, huella })).toMatchObject({ personas: gente.length });
}
type Tipo = "resultados" | "valoraciones";
const COLUMNAS = { resultados: { columnas: { persona: 0, puntaje: 1 }, maximo: 100 }, valoraciones: { columnas: { persona: 0, cumple: 1, motivo: 2 } } };
async function cargar(tipo: string, contenido: string | Buffer, campos: Record<string, string>, cookie = admin, origin?: string) {
  const res = await subir(new Request(`${BASE}/x`, { method: "POST", body: forma(contenido, campos), headers: cabeceras(cookie, origin) }), { params: Promise.resolve({ tipo }) });
  return { status: res.status, json: await res.json() };
}
const CABEZA = { resultados: "Usuario;Puntaje", valoraciones: "Documento;Cumple;Motivo" };
async function importar(tipo: Tipo, filas: string[][], opcion = tipo === "resultados" ? "ultima" : "dejar", relacion: object = COLUMNAS[tipo]) {
  const t = csv(CABEZA[tipo], filas), campos = { relacion: JSON.stringify(relacion), opcion };
  const revision = (await cargar(tipo, t, { paso: "revisar", ...campos })).json;
  return { revision, ...(await cargar(tipo, t, { paso: "importar", ...campos, huella: revision.huella ?? "x" })) };
}
const quitar = async (tipo: Tipo, id: string) => (await deshacer(pedido("x", "POST", { id }, admin), { params: Promise.resolve({ tipo }) })).status;

type Ruta = (r: Request) => Promise<Response>;
const publica = async (ruta: Ruta, cuerpo: object, origin?: string) => { const r = await ruta(pedido("fase-2", "POST", cuerpo, undefined, origin)); return { status: r.status, json: await r.json() }; };
const permiso = (q: Quien, ahora = Date.now()) => firmarPagina(q, ahora);
async function estadoDe(token: string) { return (await publica(estadoRuta, { token })).json.estado as EstadoFase2; }
async function vista(q: Quien) { const e = await estadoDe(permiso(q)); if (e.tipo !== "abierto") throw new Error(e.tipo); return e.vista; }
const contestar = (q: Quien, a = LARGA, b = LARGA, enviar = true) => publica(respuestasRuta, { token: permiso(q), a, b, enviar });
const lote = async (quienes: "falta" | "todas" = "falta", id = crypto.randomUUID(), cookie = admin) => { const r = await enviarLote(pedido("x", "POST", { quienes, lote: id }, cookie)); return { status: r.status, json: await r.json() }; };

const revision = async () => (await leerFase2()).revision;
const conRegla = async (r: Partial<Regla> = {}, estimado = {}) => guardarRegla(fuentes, TODO, ANA, await revision(), { regla: { ...REGLA, ...r }, estimado });
const simular = async () => simularFase2(fuentes, ANA, await revision());
const confirmar = async (alcance: { paises: readonly PaisSlug[] } = TODO) => confirmarFase2(fuentes, alcance, ANA, await revision());
/** Personas con prueba, respuestas y valoración, en la fase ya terminada. `null`: le falta. */
async function evaluadas(datos: { puntos: number | null; cumple: boolean | null; responde?: boolean; pais?: PaisSlug }[]): Promise<Quien[]> {
  await ENCURSO();
  const gente: Quien[] = [];
  for (const d of datos) {
    const q = await inscrita(d.pais);
    if (d.responde !== false) expect((await contestar(q)).status).toBe(200);
    gente.push(q);
  }
  const conPuntos = gente.flatMap((q, i) => (datos[i]!.puntos === null ? [] : [[q.radicado, String(datos[i]!.puntos)]]));
  if (conPuntos.length) expect((await importar("resultados", conPuntos)).status).toBe(200);
  const conValor = gente.flatMap((q, i) => (datos[i]!.cumple === null ? [] : [[q.radicado, datos[i]!.cumple ? "sí" : "no", ""]]));
  if (conValor.length) expect((await importar("valoraciones", conValor)).status).toBe(200);
  await TERMINADA();
  return gente;
}
async function pantalla(filtros: Record<string, string>, permisos = { gestiona: true, archivos: true, exporta: true }, alcance: { paises: readonly PaisSlug[] } = TODO) {
  const e = (await Fase2({ fuentes, alcance, filtros: leerFiltrosFase2(filtros), accesos: leerFiltrosAccesos({}), permisos })) as { type: (p: unknown) => Promise<ReactElement>; props: unknown };
  return renderToStaticMarkup(await e.type(e.props));
}
const auditoria = async (accion: string) => (await (await getDb()).collection(COL_AUDITORIA).find({ accion }).toArray()).map((x) => x.detalle as string);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "fase2", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48), ACCESOS_CLAVE: Buffer.alloc(32, 7).toString("base64") });
  reiniciarEntorno();
  usarEsperaEnvio(async () => {});
  [admin, coordinador, consulta] = [await sesionDe("admin"), await sesionDe("coordinador"), await sesionDe("lector")];
}, 120_000);
beforeEach(async () => {
  correos = [];
  responderCorreo = () => ({ ok: true, messageId: "m" });
  usarNotificador({ activo: true, enviar: async (c) => { const r = responderCorreo(c); if (r.ok) correos.push(c); return r; } });
  usarPreguntas([{ tu: "¿Por qué quieres participar?", vos: "¿Por qué querés participar?" }, { tu: "¿Qué te gustaría crear?", vos: "¿Qué te gustaría crear?" }]);
  await ENCURSO();
});
afterEach(async () => {
  vi.restoreAllMocks();
  const db = await getDb();
  await Promise.all([COLECCION, COL_DUPLICADOS, COL_AUDITORIA, COL_FASES, COL_IMPORTACIONES, COL_ACCESOS, COL_PUNTAJES, COL_VALORACIONES, COL_VALORACIONES_MANO, COL_FASE2, COL_RESULTADOS2, COL_CORREOS_ACCESO, COL_TAREAS, participantes.COL_PARTICIPANTES, "sel_descargas", "rateLimits"].map((c) => db.collection(c).deleteMany({})));
});
afterAll(async () => {
  usarNotificador(undefined);
  usarPreguntas();
  usarEsperaEnvio();
  delete env.ACCESOS_CLAVE;
  await cerrarDb();
  await mongo?.stop();
});

describe("reglas y textos", () => {
  it("pasa quien completó las dos tareas, llega al mínimo exacto de su ciudad y cumple", () => {
    const d = { lugar: "col|cali", puntos: 60, respondio: true, cumple: true };
    expect(evaluar(REGLA, d)).toEqual({ completa: true, motivos: [], pasa: true });
    expect(evaluar({ ...REGLA, ciudades: { "col|cali": 61 } }, d).motivos).toEqual(["minimo"]);
    expect(evaluar(REGLA, { ...d, cumple: null }).motivos).toEqual(["sin_revisar"]);
    expect(evaluar({ ...REGLA, cumplir: false }, { ...d, cumple: false }).pasa).toBe(true);
    // Con mínimo 0 igual hay que haber hecho la prueba y respondido.
    expect(evaluar({ ...REGLA, minimo: 0, cumplir: false }, { ...d, puntos: null, respondio: false, cumple: null }).motivos).toEqual(["prueba", "preguntas"]);
    expect(textoRegla(REGLA)).toBe("Pasa quien completó la prueba y las preguntas, sacó 60 puntos o más en la prueba y cumple en las preguntas.");
    expect(textoMotivos(["prueba", "nota"], 60)).toBe("No hizo la prueba. Las respuestas no cumplen.");
  });
  it("lee puntajes en otra escala y con coma, y acepta solo un sí o un no claros", () => {
    expect([leerPuntaje("7,5", 10), leerPuntaje("0", 100), leerPuntaje("33.33", 100)]).toEqual([{ valor: 75 }, { valor: 0 }, { valor: 33.3 }]);
    for (const [t, max] of [["", 100], ["101", 100], ["-1", 100], ["8/10", 10], ["1e2", 100]] as const) expect(leerPuntaje(t, max)).toHaveProperty("error");
    expect(["Sí", "SI.", "cumple", "1"].map(leerCumple)).toEqual(Array(4).fill({ valor: true }));
    expect(["No", "No  cumple", "0"].map(leerCumple)).toEqual(Array(3).fill({ valor: false }));
    for (const t of ["", "tal vez", "sí, pero no", "x"]) expect(leerCumple(t)).toHaveProperty("error");
  });
  it("el plazo va en hora de Colombia y el correo se muestra en parte", () => {
    const d = { inicio: "2027-02-18", fin: "2027-02-22" }, en = (t: string) => Date.parse(`${t}-05:00`);
    expect([en("2027-02-17T23:59:59"), en("2027-02-18T00:00:00"), en("2027-02-22T23:59:30"), en("2027-02-23T00:01:00")].map((x) => momentoFase2(d, x))).toEqual(["antes", "abierta", "abierta", "terminada"]);
    expect([en("2027-02-20T10:00"), en("2027-02-21T23:00"), en("2027-02-22T10:00")].map((x) => quedan(d, x))).toEqual(["Quedan 2 días.", "Termina mañana.", "Es el último día."]);
    expect([correoEnmascarado("lucia@x.org"), correoEnmascarado("ana@x.org")]).toEqual(["lu•••@x.org", "a•••@x.org"]);
  });
});

describe("correo con los accesos", () => {
  it("cada persona recibe solo lo suyo, aunque compartan buzón, y el usuario no queda en la base ni en los registros", async () => {
    const casa = { correo: "casa@ejemplo.org" }, [a, b, sin] = [await inscrita("col", casa), await inscrita("uy", casa), await inscrita()];
    await darAcceso([a, b]);
    expect(correos).toEqual([]);
    expect(await lote()).toMatchObject({ status: 200, json: { enviados: 2, fallidos: 0, quedan: 0, detenido: false } });
    expect(correos.map((c) => c.para)).toEqual([casa.correo, casa.correo]);
    const [ca, cb] = [a, b].map((q) => correos.find((c) => c.texto.includes(`u-${q.radicado}`))!);
    for (const parte of [ca!.html, ca!.texto]) {
      expect(parte).toContain(`clave-${a.radicado}`);
      expect(parte).toContain(URL_PRUEBA);
      expect(parte).toContain("/fase-2#");
      expect(parte).not.toContain(b.radicado);
    }
    expect(ca!.asunto).toContain("haz tu prueba");
    expect(cb!.asunto).toContain("haz tu prueba");
    const db = await getDb(), todo = JSON.stringify(await Promise.all((await db.listCollections().toArray()).map((c) => db.collection(c.name).find().toArray())));
    for (const s of [`u-${a.radicado}`, `clave-${a.radicado}`]) expect(todo).not.toContain(s);
    expect(correos.some((c) => c.texto.includes(sin.radicado))).toBe(false);
  });
  it("repetir el envío solo le escribe a quienes faltan, y la misma tanda no escribe dos veces", async () => {
    const [a, b] = [await inscrita(), await inscrita()], tanda = crypto.randomUUID();
    await darAcceso([a]);
    await Promise.all([lote("falta"), lote("falta"), lote("falta")]);
    expect(correos).toHaveLength(1);
    await darAcceso([b]);
    expect((await lote()).json.enviados).toBe(1);
    expect((await lote()).json.enviados).toBe(0);
    await lote("todas", tanda);
    await lote("todas", tanda);
    expect(correos).toHaveLength(4);
    // Con otra contraseña, el correo que ya salió no sirve: vuelve a quedar por enviar.
    await darAcceso([a], "cambiar", "2");
    expect((await vista(a)).acceso).toEqual({ estado: "en_camino" });
    expect((await lote()).json.enviados).toBe(1);
    expect(correos.at(-1)!.texto).toContain(`clave2-${a.radicado}`);
  });
  it("no sale nada sin las dos preguntas, sin servicio de correo, con el plazo terminado o sin permiso", async () => {
    const a = await inscrita("uy");
    await darAcceso([a]);
    expect((await lote("falta", undefined, coordinador)).status).toBe(403);
    usarPreguntas();
    expect((await lote()).status).toBe(409);
    usarPreguntas([{ tu: "¿Uno?", vos: "¿Uno?" }, { tu: "¿Dos?", vos: "¿Dos?" }]);
    await TERMINADA();
    expect((await lote()).status).toBe(409);
    await ENCURSO();
    usarNotificador({ activo: false, enviar: async (c) => { correos.push(c); return { ok: true, messageId: "m" }; } });
    expect((await lote()).status).toBeGreaterThanOrEqual(400);
    expect(correos).toEqual([]);
  });
  it("si el servicio falla seguido se detiene, y quien falló sigue por enviar", async () => {
    const gente = [];
    for (let i = 0; i < 25; i++) gente.push(await inscrita());
    await darAcceso(gente);
    responderCorreo = () => ({ ok: false, error: "caído" });
    const { json } = await lote();
    expect(json).toMatchObject({ enviados: 0, detenido: true });
    expect(json.quedan).toBeGreaterThan(0);
    responderCorreo = () => ({ ok: true, messageId: "m" });
    expect((await lote()).json).toMatchObject({ enviados: 25, quedan: 0 });
  });
  it("administración corrige una dirección: el correo sale a la nueva y el enlace que fue a la anterior deja de servir", async () => {
    const a = await inscrita(), viejo = permiso(a);
    await darAcceso([a]);
    const r = await enviarUno(pedido("x", "POST", { correo: "nueva@ejemplo.org" }, admin), { params: Promise.resolve({ id: a.id }) });
    expect(r.status).toBe(200);
    expect(correos.map((c) => c.para)).toEqual(["nueva@ejemplo.org"]);
    expect((await estadoDe(viejo)).tipo).toBe("no_valido");
    expect(await vista({ ...a, correo: "nueva@ejemplo.org" })).toMatchObject({ correo: "nu•••@ejemplo.org", acceso: { estado: "enviado" } });
    expect(JSON.stringify(await (await getDb()).collection(COL_AUDITORIA).find().toArray())).not.toContain("nueva@ejemplo.org");
  });
});

describe("página del postulante", () => {
  it("nunca recibe el usuario, la contraseña, el puntaje ni la dirección completa", async () => {
    const a = await inscrita();
    expect((await vista(a)).acceso).toEqual({ estado: "en_camino" });
    await darAcceso([a]);
    // Importado pero sin enviar: sigue en camino.
    expect((await vista(a)).acceso).toEqual({ estado: "en_camino" });
    await lote();
    await importar("resultados", [[`u-${a.radicado}`, "87"]]);
    const e = JSON.stringify(await estadoDe(permiso(a)));
    expect(e).toContain(URL_PRUEBA);
    for (const s of [`u-${a.radicado}`, `clave-${a.radicado}`, a.correo, a.id, "secreto"]) expect(e).not.toContain(s);
    // Como valor suelto: «87» también puede aparecer dentro de una fecha o de la firma.
    expect(e).not.toMatch(/[:"[,]87[",}\]]/);
    expect((await vista(a)).pruebaRealizada).toBeTypeOf("number");
  });
  it("el enlace dura 48 horas; vencido solo sirve para pedir otro, y uno alterado o de otra cosa no sirve", async () => {
    const a = await inscrita(), vencido = permiso(a, Date.now() - 48 * HORA - 1000);
    expect((await estadoDe(permiso(a, Date.now() - 47 * HORA))).tipo).toBe("abierto");
    expect(await estadoDe(vencido)).toMatchObject({ tipo: "vencido", correo: correoEnmascarado(a.correo) });
    for (const [ruta, extra] of [[accesosRuta, {}], [respuestasRuta, { a: LARGA, b: LARGA, enviar: true }]] as const) expect((await publica(ruta, { token: vencido, ...extra })).status).toBe(410);
    expect((await publica(enlaceRuta, { token: vencido })).status).toBe(200);
    expect(correos).toHaveLength(1);
    const nuevo = /fase-2#([^\s"]+)/.exec(correos[0]!.texto)![1]!;
    expect((await estadoDe(nuevo)).tipo).toBe("abierto");
    expect(correos[0]!.texto).not.toMatch(/contraseña:/i);
    expect((await publica(enlaceRuta, { token: vencido })).status).toBe(429);
    const t = permiso(a);
    for (const malo of [`${t}x`, "x".repeat(40)]) expect((await estadoDe(malo)).tipo).toBe("no_valido");
    expect((await publica(estadoRuta, { token: t }, "https://otro.org")).status).toBe(403);
    expect(enlacePagina(a, 0)).toMatch(/\/fase-2#/);
  });
  it("quien no está en la fase 2, o quedó marcada como repetida, no entra", async () => {
    const [a, b] = [await inscrita(), await inscrita()];
    await guardarDecision({ ancla: a.id, version: 1, ids: [a.id, b.id], tipo: "misma", personas: [{ ids: [a.id, b.id], conserva: a.id }], por: "Ana", usuarioId: "a", creadoEn: new Date() });
    expect((await estadoDe(permiso(b))).tipo).toBe("no_valido");
    await (await getDb()).collection(participantes.COL_PARTICIPANTES).deleteMany({});
    expect((await estadoDe(permiso(a))).tipo).toBe("no_valido");
  });
  it("puede pedir los accesos otra vez a los 5 minutos, no antes", async () => {
    const a = await inscrita(), pedir = () => publica(accesosRuta, { token: permiso(a) });
    await darAcceso([a]);
    expect((await pedir()).status).toBe(410);
    await lote();
    expect((await pedir()).status).toBe(429);
    await (await getDb()).collection(COL_CORREOS_ACCESO).updateOne({ inscripcion: a.id }, { $set: { enviadoEn: new Date(Date.now() - 6 * 60_000) } });
    const varias = await Promise.all([pedir(), pedir(), pedir()]);
    expect(varias.map((r) => r.status).sort()).toEqual([200, 429, 429]);
    expect(correos).toHaveLength(2);
    expect(JSON.stringify(varias)).not.toContain("clave-");
  });
  it("guarda el borrador, no lo muestra como enviado y lo entrega una sola vez", async () => {
    const a = await inscrita("uy");
    expect((await vista(a)).preguntas![0]).toBe("¿Por qué querés participar?");
    expect((await contestar(a, "corta", "", false)).json).toMatchObject({ ok: true, enviadasEn: null });
    expect(await vista(a)).toMatchObject({ respuestas: { a: "corta", b: "" }, enviadasEn: null });
    expect((await listarSeguimiento(fuentes, TODO, leerFiltrosFase2({}))).filas[0]!.respondio).toBe(false);
    for (const b of ["x".repeat(99), " ".repeat(150)]) expect((await contestar(a, LARGA, b)).status).toBe(400);
    expect((await contestar(a, LARGA, "x".repeat(601))).status).toBe(400);
    expect((await contestar(a, `  ${LARGA} `, LARGA)).status).toBe(200);
    // Una pestaña vieja que guarda después no cambia lo enviado.
    expect((await contestar(a, "otra cosa", "", false)).json.enviadasEn).toBeTypeOf("number");
    expect((await contestar(a, "y".repeat(200), "y".repeat(200))).status).toBe(200);
    expect((await vista(a)).respuestas).toEqual({ a: LARGA, b: LARGA });
  });
  it("antes y después del plazo se puede mirar, pero no responder; ampliar la fecha lo vuelve a abrir", async () => {
    const a = await inscrita();
    for (const [desde, hasta, momento] of [[2, 5, "antes"], [-5, -1, "terminada"]] as const) {
      await fechas(desde, hasta);
      expect((await vista(a)).momento).toBe(momento);
      expect((await contestar(a)).status).toBe(409);
      expect((await publica(abrir, { token: permiso(a) })).status).toBe(410);
    }
    await fechas(-5, 1);
    expect((await contestar(a)).status).toBe(200);
    expect((await publica(abrir, { token: permiso(a) })).status).toBe(200);
    expect((await vista(a)).abrioLaPrueba).toBe(true);
  });
  it("mientras falten los textos de las preguntas, la página lo dice y no recibe respuestas", async () => {
    const a = await inscrita();
    usarPreguntas();
    expect((await vista(a)).preguntas).toBeNull();
    expect((await contestar(a)).status).toBe(409);
  });
  it("cada persona tiene su propio límite de consultas", async () => {
    const [a, b] = [await inscrita(), await inscrita()], ahora = Date.now();
    for (let i = 0; i < 600; i++) await verFase2(fuentes.personas, permiso(a), ahora);
    expect(await verFase2(fuentes.personas, permiso(a), ahora)).toEqual({ ok: false, error: "limite" });
    expect((await verFase2(fuentes.personas, permiso(b), ahora)).ok).toBe(true);
  }, 30_000);
  it("no se indexa ni manda la dirección a otros sitios", () => {
    expect(metadata).toMatchObject({ robots: { index: false, follow: false }, referrer: "no-referrer" });
    expect(renderToStaticMarkup(PaginaFase2())).toContain("Abriendo tu página");
  });
});

describe("resultados de la prueba", () => {
  it("reconoce a la persona por usuario, número o documento, y explica lo que no entra", async () => {
    const [a, b, c, d, rep] = [await inscrita(), await inscrita("col", { documento: "80123456" }), await inscrita(), await inscrita(), await inscrita()];
    const fuera = await inscrita();
    await (await getDb()).collection(participantes.COL_PARTICIPANTES).deleteOne({ inscripcion: fuera.id });
    await guardarDecision({ ancla: a.id, version: 1, ids: [a.id, rep.id], tipo: "misma", personas: [{ ids: [a.id, rep.id], conserva: a.id }], por: "Ana", usuarioId: "a", creadoEn: new Date() });
    await darAcceso([a]);
    const r = await importar("resultados", [[`U-${a.radicado}`, "80"], ["80.123.456", "70,5"], [c.radicado.toLowerCase(), "0"], ["nadie", "50"], [fuera.radicado, "50"], [rep.radicado, "50"], [d.radicado, "abc"], ["", "50"]]);
    expect(r.revision).toMatchObject({ total: 8, entran: 3 });
    expect(r.revision.fallas.map((f: { motivo: string }) => f.motivo)).toEqual(["No la encontramos en la fase 2", "La persona no está en la fase 2", "Está marcada como «Repetida»", "No es un número", "No dice de quién es"]);
    expect(r).toMatchObject({ status: 200, json: { personas: 3 } });
    const { filas } = await listarSeguimiento(fuentes, TODO, leerFiltrosFase2({}));
    expect(Object.fromEntries(filas.map((f) => [f.id, f.puntos]))).toEqual({ [a.id]: 80, [b.id]: 70.5, [c.id]: 0, [d.id]: null });
  });
  it("un documento igual en dos personas no se adivina", async () => {
    await inscrita("col", { documento: "555" }); await inscrita("ecu", { documento: "555" });
    expect((await importar("resultados", [["555", "50"]])).revision.fallas[0].motivo).toMatch(/más de una persona/);
  });
  it("si una persona se repite en el archivo se aplica la opción elegida", async () => {
    const a = await inscrita(), filas = [[a.radicado, "90"], [a.radicado, "60"]];
    for (const [opcion, puntos] of [["ultima", 60], ["alta", 90]] as const) {
      expect((await importar("resultados", filas, opcion)).status).toBe(200);
      expect((await verPersonaFase2(fuentes, TODO, a.id))!.puntos).toBe(puntos);
    }
    expect((await importar("resultados", filas, "no")).status).toBe(400);
  });
  it("deshacer devuelve el puntaje anterior y solo se puede con la última importación", async () => {
    const a = await inscrita();
    const uno = await importar("resultados", [[a.radicado, "40"]]), dos = await importar("resultados", [[a.radicado, "8"]], "ultima", { ...COLUMNAS.resultados, maximo: 10 });
    expect((await verPersonaFase2(fuentes, TODO, a.id))!.puntos).toBe(80);
    expect(await quitar("resultados", uno.json.id)).toBe(409);
    expect(await quitar("resultados", dos.json.id)).toBe(200);
    expect((await verPersonaFase2(fuentes, TODO, a.id))!.puntos).toBe(40);
    expect(await quitar("resultados", uno.json.id)).toBe(200);
    expect((await vista(a)).pruebaRealizada).toBeNull();
    expect(await auditoria("fase2_deshecha")).toHaveLength(2);
  });
  it("no importa si algo cambió desde la revisión, y dos importaciones a la vez no se pisan", async () => {
    const a = await inscrita(), t = csv(CABEZA.resultados, [[a.radicado, "50"]]), campos = { relacion: JSON.stringify(COLUMNAS.resultados), opcion: "ultima" };
    const { huella } = (await cargar("resultados", t, { paso: "revisar", ...campos })).json;
    expect((await cargar("resultados", csv(CABEZA.resultados, [[a.radicado, "99"]]), { paso: "importar", ...campos, huella })).status).toBe(409);
    const juntas = await Promise.all([1, 2, 3].map(() => cargar("resultados", t, { paso: "importar", ...campos, huella })));
    expect(juntas.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });
  it("sugiere las columnas y rechaza relaciones o archivos que no sirven", async () => {
    const a = await inscrita(), t = csv(CABEZA.resultados, [[a.radicado, "7"]]);
    expect((await cargar("resultados", t, { paso: "leer" })).json).toMatchObject({ sugerida: { persona: 0, puntaje: 1 }, filas: 1, muestra: [[a.radicado, "7 de 100"]] });
    for (const mala of [{ columnas: { persona: 0, puntaje: 0 } }, { columnas: { persona: 0, puntaje: 9 } }, { columnas: { persona: null, puntaje: 1 } }, {}])
      expect((await cargar("resultados", t, { paso: "revisar", relacion: JSON.stringify(mala), opcion: "ultima" })).status).toBe(400);
    expect((await cargar("resultados", "", { paso: "leer" })).status).toBe(400);
    expect((await cargar("otra", t, { paso: "leer" })).status).toBe(404);
  });
});

describe("las dos preguntas", () => {
  const bajar = (q: string, cookie = admin) => bajarRespuestas(new Request(`${BASE}/x?${q}`, { headers: cabeceras(cookie) }));
  it("el archivo para analizar va sin datos personales, y el mismo archivo lleno se vuelve a subir", async () => {
    const [a, b, sin] = [await inscrita(), await inscrita("col", { nombres: "=1+1" }), await inscrita()];
    await contestar(a); await contestar(b, `=cmd ${LARGA}`);
    await contestar(sin, "solo un borrador", "", false);
    const texto = await (await bajar("formato=csv")).text();
    expect(texto).toContain(a.radicado);
    expect(texto).toContain("¿Por qué quieres participar?");
    expect(texto).toContain("'=cmd");
    for (const s of ["Nombre", "Apellido", "ejemplo.org", "secreto", sin.radicado, "solo un borrador", "2006"]) expect(texto).not.toContain(s);
    expect((await auditoria("exportacion"))[0]).toBe("fase 2, respuestas; formato=csv; cuáles=por; filas=2; datos de la persona=ninguno");
    expect(await (await bajar("formato=csv&datos=nombre,pais,correo")).text()).toContain("Colombia");
    expect((await bajar("", coordinador)).status).toBe(403);

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(await (await bajar("formato=xlsx")).arrayBuffer());
    const h = libro.worksheets[0]!;
    expect(h.actualRowCount).toBe(3);
    h.eachRow((fila, i) => { if (i > 1) { fila.getCell(4).value = fila.getCell(1).value === a.radicado ? "Sí" : "No cumple"; fila.getCell(5).value = "por la IA"; } });
    const lleno = Buffer.from(await libro.xlsx.writeBuffer());
    const { sugerida } = (await cargar("valoraciones", lleno, { paso: "leer" })).json, campos = { relacion: JSON.stringify({ columnas: sugerida }), opcion: "dejar" };
    const { huella } = (await cargar("valoraciones", lleno, { paso: "revisar", ...campos })).json;
    expect((await cargar("valoraciones", lleno, { paso: "importar", ...campos, huella })).status).toBe(200);
    const l = await listarPreguntas(fuentes, TODO, leerFiltrosFase2({}));
    expect(l.cifras).toEqual({ si: 1, no: 1, sin: 1 });
    expect(l.filas.find((f) => f.id === b.id)!.valoracion).toMatchObject({ cumple: false, motivo: "por la IA", via: "archivo" });
    // Ya valoradas: no salen otra vez, salvo que se pidan todas.
    expect((await (await bajar("formato=csv")).text()).trim().split("\r\n")).toHaveLength(1);
    expect(await (await bajar("formato=csv&cuales=todas")).text()).toContain(a.radicado);
  });
  it("no valora a quien no ha respondido ni a quien sale con dos valores", async () => {
    const [a, b] = [await inscrita(), await inscrita()];
    await contestar(a);
    const { revision: r } = await importar("valoraciones", [[a.radicado, "sí", ""], [a.radicado, "no", ""], [b.radicado, "sí", ""]]);
    expect(r).toMatchObject({ entran: 0 });
    expect(r.fallas.map((f: { motivo: string }) => f.motivo)).toEqual(["Está 2 veces, con valores distintos", "Está 2 veces, con valores distintos", "Todavía no ha respondido las preguntas"]);
  });
  it("lo revisado a mano se conserva, salvo que se pida cambiarlo; después se puede volver a revisar", async () => {
    const a = await inscrita(), valor = async () => (await verPersonaFase2(fuentes, TODO, a.id))!.valoracion;
    const mano = (cumple: boolean) => revisarPersona(fuentes, TODO, ANA, { inscripcion: a.id, cumple, motivo: "no responde lo que se pregunta" });
    expect(await mano(true)).toMatchObject({ ok: false, error: "sin_respuestas" });
    await contestar(a);
    expect((await mano(false)).ok).toBe(true);
    expect((await importar("valoraciones", [[a.radicado, "sí", ""]])).revision).toMatchObject({ entran: 0, porDecidir: 1 });
    const { json } = await importar("valoraciones", [[a.radicado, "sí", ""]], "cambiar");
    expect(await valor()).toMatchObject({ cumple: true, via: "archivo" });
    expect(await quitar("valoraciones", json.id)).toBe(200);
    expect(await valor()).toMatchObject({ cumple: false, via: "mano", por: "Ana" });
    await importar("valoraciones", [[a.radicado, "sí", ""]], "cambiar");
    await mano(false);
    expect(await valor()).toMatchObject({ cumple: false, via: "mano" });
  });
});

describe("simulación, decisiones y confirmación", () => {
  it("dice quién pasaría y por qué no, por país y ciudad, y compara con la anterior", async () => {
    await evaluadas([{ puntos: 80, cumple: true }, { puntos: 50, cumple: true }, { puntos: 90, cumple: false }, { puntos: 90, cumple: null }, { puntos: null, cumple: null, responde: false }, { puntos: 70, cumple: true, pais: "uy" }]);
    expect(await simular()).toMatchObject({ ok: false, error: "datos" });
    await conRegla({}, { "col|bogota": 10 });
    expect(await simular()).toMatchObject({ ok: true, total: 6, pasan: 2 });
    const lugares = await fuentes.inscripciones.lugares(), r = resumirFase2(await leerFase2(), lugares, 0)!;
    expect(r.todo).toMatchObject({ ahora: { total: 6, completos: 5, pasan: 2 }, antes: null, estimado: 10 });
    expect(r.paises.map((p) => [p.pais, p.ahora.pasan])).toEqual([["col", 1], ["uy", 1]]);
    expect(Object.fromEntries(r.motivos.map((m) => [m.id, m.cuantos]))).toEqual({ prueba: 1, preguntas: 1, minimo: 1, nota: 1, sin_revisar: 1 });
    await conRegla({ minimo: 40 });
    expect((await verFase2Panel(fuentes, TODO)).vista.viejo).toBe("regla");
    await simular();
    expect(resumirFase2(await leerFase2(), lugares, 0)!.todo).toMatchObject({ ahora: { pasan: 3 }, antes: { pasan: 2 } });
    expect(await (await getDb()).collection(COL_RESULTADOS2).countDocuments()).toBe(6);
  });
  it("un mínimo por ciudad vale solo ahí, y quien ve un país no borra lo de los demás", async () => {
    await evaluadas([{ puntos: 50, cumple: true }, { puntos: 50, cumple: true, pais: "uy" }]);
    await conRegla({ ciudades: { "col|bogota": 50, "col|inventada": 1 } }, { "col|bogota": 9 });
    expect(await simular()).toMatchObject({ pasan: 1 });
    expect(await guardarRegla(fuentes, SOLO_UY, ANA, await revision(), { regla: { ...REGLA, ciudades: { "uy|paysandu": 45, "col|bogota": 1 } }, estimado: {} })).toMatchObject({ ok: true, cambio: true });
    expect(await leerFase2()).toMatchObject({ regla: { ciudades: { "col|bogota": 50, "uy|paysandu": 45 } }, estimado: { "col|bogota": 9 } });
    expect(await guardarRegla(fuentes, TODO, ANA, 0, { regla: REGLA, estimado: {} })).toMatchObject({ ok: false, error: "conflicto" });
  });
  it("la decisión a mano pide motivo, manda sobre la regla y se puede devolver", async () => {
    const [a, b] = await evaluadas([{ puntos: 10, cumple: true }, { puntos: 90, cumple: true }]);
    await conRegla(); await simular();
    const decidir = (q: Quien, pasa: boolean | null, motivo = "Tuvo un corte de luz durante la prueba") => decidirFase2(TODO, ANA, { inscripcion: q.id, pasa, motivo });
    expect(await decidir(a!, true, "corto")).toMatchObject({ ok: false, error: "datos" });
    expect(await decidir(b!, true)).toMatchObject({ ok: false, error: "conflicto" });
    expect(await decidirFase2(SOLO_UY, ANA, { inscripcion: a!.id, pasa: true, motivo: "motivo suficiente" })).toMatchObject({ error: "no_encontrado" });
    expect((await decidir(a!, true)).ok).toBe(true);
    const f = await leerFase2(), l = await listarResultado2(fuentes, TODO, f, leerFiltrosFase2({ mano: "si" }));
    expect(l).toMatchObject({ cuenta: 1, resumen: { total: 2, pasan: 2, aMano: 1 } });
    expect(l.filas[0]).toMatchObject({ id: a!.id, pasa: true, aMano: true, motivo: "Tuvo un corte de luz durante la prueba" });
    // Simular otra vez conserva la decisión.
    await simular();
    expect((await verPersonaFase2(fuentes, TODO, a!.id))!.resultado).toMatchObject({ pasa: true, sistema: false, mano: { por: "Ana" } });
    expect((await decidir(a!, null)).ok).toBe(true);
    expect((await verPersonaFase2(fuentes, TODO, a!.id))!.resultado!.pasa).toBe(false);
  });
  it("no confirma antes de tiempo, sin simular, con datos nuevos, con respuestas por revisar ni sin los cuatro países", async () => {
    const [a, b] = await evaluadas([{ puntos: 80, cumple: true }, { puntos: 80, cumple: null }]);
    await conRegla();
    expect(await confirmar()).toMatchObject({ error: "sin_simulacion" });
    await simular();
    expect(await confirmar(SOLO_UY)).toMatchObject({ error: "alcance" });
    expect(await confirmar()).toMatchObject({ error: "sin_revisar" });
    expect((await verFase2Panel(fuentes, TODO)).vista.pendientes).toBe(1);
    await revisarPersona(fuentes, TODO, ANA, { inscripcion: b!.id, cumple: false, motivo: "" });
    expect(await confirmar()).toMatchObject({ error: "vieja" });
    await simular();
    await ENCURSO();
    expect(await confirmar()).toMatchObject({ error: "abierta" });
    await TERMINADA();
    expect(await participantes.enFase(3)).toEqual([]);
    expect(await confirmar()).toMatchObject({ ok: true, pasan: 1, total: 2 });
    expect(await participantes.enFase(3)).toEqual([a!.id]);
  });
  it("después de confirmar nada cambia: ni datos, ni reglas, ni respuestas, aunque se amplíe la fecha", async () => {
    const [a] = await evaluadas([{ puntos: 80, cumple: true }]);
    await conRegla(); await simular();
    const nueva = await inscrita();
    const { id } = (await (await getDb()).collection(COL_IMPORTACIONES).findOne({ tipo: "resultados" }).then((x) => ({ id: x!._id.toHexString() })));
    // La persona nueva entró después de simular: hay que volver a simular.
    expect(await confirmar()).toMatchObject({ error: "vieja" });
    await simular();
    expect((await confirmar()).ok).toBe(true);
    await ENCURSO();
    expect((await importar("resultados", [[nueva.radicado, "90"]])).status).toBe(409);
    expect(await quitar("resultados", id)).toBe(409);
    expect((await contestar(nueva)).status).toBe(409);
    expect(await conRegla({ minimo: 1 })).toMatchObject({ error: "confirmada" });
    expect(await simular()).toMatchObject({ error: "confirmada" });
    expect(await decidirFase2(TODO, ANA, { inscripcion: a!.id, pasa: false, motivo: "motivo suficiente" })).toMatchObject({ error: "confirmada" });
    expect(await revisarPersona(fuentes, TODO, ANA, { inscripcion: a!.id, cumple: false, motivo: "" })).toMatchObject({ error: "confirmada" });
    expect((await lote()).status).toBe(409);
    expect(await confirmar()).toMatchObject({ ok: false, error: "conflicto" });
    expect(await participantes.enFase(3)).toEqual([a!.id]);
  });
  it("un dato que entra justo mientras se confirma impide confirmar, y tres confirmaciones a la vez son una", async () => {
    await evaluadas([{ puntos: 80, cumple: true }]);
    await conRegla(); await simular();
    const { estado } = fuentes.inscripciones;
    const conCambio = { ...fuentes, inscripciones: { ...fuentes.inscripciones, estado: async () => { await anotarDatos(); return estado(); } } };
    expect(await confirmarFase2(conCambio, TODO, ANA, await revision())).toMatchObject({ ok: false, error: "conflicto" });
    await simular();
    expect(await participantes.enFase(3)).toEqual([]);
    const r = await revision(), varias = await Promise.all([1, 2, 3].map(() => confirmarFase2(fuentes, TODO, ANA, r)));
    expect(varias.filter((x) => x.ok)).toHaveLength(1);
  });
  it("si se corta a la mitad, repetir la confirmación la termina sin duplicar", async () => {
    const [a] = await evaluadas([{ puntos: 80, cumple: true }]);
    await conRegla(); await simular();
    vi.spyOn(participantes, "pasarAFase").mockRejectedValueOnce(new Error("se cayó"));
    await expect(confirmar()).rejects.toThrow();
    expect((await verFase2Panel(fuentes, TODO)).vista.confirmada).toMatchObject({ lista: false });
    expect(await confirmar()).toMatchObject({ ok: true, pasan: 1 });
    expect(await participantes.enFase(3)).toEqual([a!.id]);
  });
});

describe("permisos y registros", () => {
  const ID = "a".repeat(24);
  const RUTAS: [string, (cookie?: string, origin?: string) => Promise<Response>][] = [
    ["regla", (c, o) => reglaRuta(pedido("x", "PUT", { revision: 0, regla: REGLA, estimado: {} }, c, o))],
    ["simular", (c, o) => simularRuta(pedido("x", "POST", { revision: 0 }, c, o))],
    ["decision", (c, o) => decisionRuta(pedido("x", "POST", { id: ID, pasa: true, motivo: "motivo suficiente" }, c, o))],
    ["valoracion", (c, o) => valoracionRuta(pedido("x", "POST", { id: ID, cumple: true }, c, o))],
    ["confirmar", (c, o) => confirmarRuta(pedido("x", "POST", { revision: 0 }, c, o))],
  ];
  it("sin sesión, sin permiso o desde otro sitio no se cambia nada, y el intento queda registrado", async () => {
    for (const [nombre, ruta] of RUTAS) {
      expect([nombre, (await ruta()).status, (await ruta(consulta)).status, (await ruta(admin, "https://otro.org")).status]).toEqual([nombre, 401, 403, 403]);
    }
    expect(await auditoria("fase2_denegado")).toHaveLength(RUTAS.length);
    const t = csv(CABEZA.resultados, [["x", "1"]]);
    expect((await cargar("resultados", t, { paso: "leer" }, coordinador)).status).toBe(403);
    expect((await cargar("resultados", t, { paso: "leer" }, "x=1")).status).toBe(401);
    expect((await leerFase2()).revision).toBe(0);
  });
  it("coordinación revisa y decide solo en sus países, y no exporta ni confirma", async () => {
    const [col, uy] = await evaluadas([{ puntos: 80, cumple: null }, { puntos: 80, cumple: null, pais: "uy" }]);
    const valorar = (q: Quien) => valoracionRuta(pedido("x", "POST", { id: q.id, cumple: false, motivo: "texto privado del motivo" }, coordinador));
    expect((await valorar(col!)).status).toBe(404);
    expect(await (await valorar(uy!)).json()).toEqual({ ok: true, siguiente: null });
    expect(await auditoria("fase2_valoracion")).toEqual([`${uy!.radicado}: no cumple`]);
    expect((await reglaRuta(pedido("x", "PUT", { revision: await revision(), regla: REGLA, estimado: {} }, coordinador))).status).toBe(200);
    expect((await simularRuta(pedido("x", "POST", { revision: await revision() }, coordinador))).status).toBe(200);
    expect((await decisionRuta(pedido("x", "POST", { id: uy!.id, pasa: true, motivo: "motivo suficiente" }, coordinador))).status).toBe(200);
    expect((await confirmarRuta(pedido("x", "POST", { revision: await revision() }, coordinador))).status).toBe(403);
    const deQuien = (q: Quien) => persona(new Request(`${BASE}/x`, { headers: cabeceras(coordinador) }), { params: Promise.resolve({ id: q.id }) });
    expect([(await deQuien(col!)).status, (await deQuien(uy!)).status]).toEqual([404, 200]);
    const baja = (cookie: string) => exportar(new Request(`${BASE}/x?formato=csv&decision=si&q=Nombre`, { headers: cabeceras(cookie) }));
    expect((await baja(coordinador)).status).toBe(403);
    const texto = await (await baja(admin)).text();
    expect(texto).toContain(`${uy!.radicado};`);
    expect(texto).toContain(";80;Pasa;motivo suficiente;Sí");
    expect(texto).not.toContain(col!.radicado);
    expect((await auditoria("exportacion"))[0]).toBe("fase 2, resultado; formato=csv; filas=1; filtros=decisión=si, con búsqueda");
  });
});

describe("pantallas", () => {
  const LECTURA = { gestiona: false, archivos: false, exporta: false };
  it("cada pestaña se dibuja, y quien solo consulta no ve acciones ni otros países", async () => {
    const [col, uy] = await evaluadas([{ puntos: 80, cumple: true }, { puntos: 40, cumple: false, pais: "uy" }]);
    await conRegla(); await simular();
    for (const v of ["accesos", "seguimiento", "preguntas", "simulacion", "resultado"]) {
      const todo = await pantalla({ vista: v }), poco = await pantalla({ vista: v }, LECTURA, SOLO_UY);
      if (v !== "simulacion") { expect(todo).toContain(col!.radicado); expect(poco).toContain(uy!.radicado); }
      expect(poco).not.toContain(col!.radicado);
      expect(todo).not.toContain("secreto");
      for (const s of ["Subir ", "Descargar", "Confirmar fase", "Simular otra vez", "Enviar correo", "Exportar"]) expect(poco, `${v}: ${s}`).not.toContain(s);
    }
    expect(await pantalla({ vista: "resultado", decision: "si" })).not.toContain(uy!.radicado);
  });
  it("antes de la fase solo están los accesos; sin personas lo dice; al confirmar quedan bloqueadas", async () => {
    await fechas(2, 5);
    expect(await pantalla({})).toMatch(/fase 1/i);
    await evaluadas([{ puntos: 80, cumple: true }]);
    await fechas(2, 5);
    expect(await pantalla({ vista: "resultado" })).not.toContain("Pasa");
    await TERMINADA();
    await conRegla(); await simular(); await confirmar();
    const h = await pantalla({});
    expect(h).toContain("onfirmada");
    expect(h).not.toContain("Confirmar fase 2</button>");
  });
});
