// Fase 1 de la selección: evaluación de criterios, simulación, cambios a mano, confirmación y permisos.
// MongoDB en memoria. Todos los datos son falsos.
import { ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fuentesFase1 as fuentes } from "@/app/_datos/fase1";
import { PUT as criterios } from "@/app/api/admin/seleccion/fase-1/criterios/route";
import { POST as confirmarRuta } from "@/app/api/admin/seleccion/fase-1/confirmar/route";
import { POST as decisionRuta } from "@/app/api/admin/seleccion/fase-1/decision/route";
import { GET as exportar } from "@/app/api/admin/seleccion/fase-1/exportar/route";
import { GET as persona } from "@/app/api/admin/seleccion/fase-1/persona/[id]/route";
import { POST as simularRuta } from "@/app/api/admin/seleccion/fase-1/simular/route";
import { POST as login } from "@/app/api/auth/login/route";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import { COL_DUPLICADOS, guardarDecision } from "@/modules/inscripcion/panel/decisiones";
import { preguntasDeCriterios } from "@/modules/inscripcion/panel/paraSeleccion";
import { COLECCION } from "@/modules/inscripcion/repository";
import Fase1 from "@/modules/seleccion/components/Fase1";
import { aCien, avisosCriterio, erroresCriterio, evaluar, evaluarPersona, maximoPosible, type Ajustes, type Criterio, type Pregunta } from "@/modules/seleccion/fase1/criterios";
import { leerFiltrosFase1 } from "@/modules/seleccion/fase1/filtros";
import { COL_DECISIONES, COL_FASE1, COL_RESULTADOS, leerFase1 } from "@/modules/seleccion/fase1/repository";
import { confirmar, decidir, guardarAjustes, listarResultado, resumir, simular, verFase1, verPersona } from "@/modules/seleccion/fase1/service";
import * as participantes from "@/modules/seleccion/participantes";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { COL_FASES, guardarFases, leerFases } from "@/shared/convocatoria/fases";
import { cerrarDb, getDb } from "@/shared/db/mongo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const env = process.env as Record<string, string | undefined>;
const CLAVE = "Temporal-de-prueba-1", BASE = "http://localhost/api/admin/seleccion/fase-1";
type Alcance = { paises: readonly PaisSlug[]; verSensibles: boolean };
const TODO: Alcance = { paises: PAISES, verSensibles: true }, SOLO_UY: Alcance = { paises: ["uy"], verSensibles: false };
const ANA = { id: "a", nombre: "Ana" };
const CERRADAS = JSON.stringify(Object.fromEntries(PAISES.map((p) => [p, { estado: "cerrada" }])));
let mongo: MongoMemoryServer, n = 0;
let admin = "", coordinador = "", consulta = "";

const INTERNET: Criterio = { id: "k1", grupo: "debe", pregunta: "internet", nombre: "Acceso a internet", condicion: { tipo: "opciones", opciones: ["si"] }, puntos: 0, activo: true };
const EDAD: Criterio = { id: "k2", grupo: "debe", pregunta: "fechaNacimiento", nombre: "Edad máxima", condicion: { tipo: "max", valor: 25 }, puntos: 0, activo: true };
const NOTA: Criterio = { id: "k3", grupo: "suma", pregunta: "promedio", nombre: "Nota promedio", condicion: { tipo: "proporcion" }, puntos: 60, activo: true };
const HORAS: Criterio = { id: "k4", grupo: "suma", pregunta: "horas", nombre: "Horas disponibles", condicion: { tipo: "opciones", opciones: ["mas15", "10a15"] }, puntos: 40, activo: true };
const INGRESOS: Criterio = { id: "k5", grupo: "debe", pregunta: "ingresos", nombre: "Ingresos del hogar", condicion: { tipo: "opciones", opciones: ["menos1", "1a2"] }, puntos: 0, activo: true };
const AJUSTES: Ajustes = { criterios: [INTERNET, EDAD, NOTA, HORAS], minimo: 50, estimado: {} };

async function inscrita(pais: PaisSlug = "col", extra: Record<string, unknown> = {}): Promise<string> {
  n++;
  const _id = new ObjectId();
  await (await getDb()).collection(COLECCION).insertOne({
    _id, convocatoria: "jc-2027", pais, radicado: `JC27-CO-${String(n).padStart(8, "0")}`, nombres: `Nombre${n}`, apellidos: "Prueba", fechaNacimiento: "2006-05-05", correo: `p${n}@ejemplo.org`, whatsapp: "+573000001000",
    tipoDocumento: "cc", documento: String(7_000_000 + n), sede: { col: "bogota", ecu: "quito", pan: "panama", uy: "paysandu" }[pais], ciudad: "x", edad: 20, alertas: [], creadoEn: new Date(),
    genero: "femenino", poblaciones: ["ninguna"], internet: true, horas: "mas15", promedio: { col: 5, ecu: 10, pan: 5, uy: 12 }[pais], ...extra,
  });
  return _id.toHexString();
}
const revision = async () => (await leerFase1()).revision;
const guardar = async (a: Partial<Ajustes> = {}, alcance = TODO) => guardarAjustes(fuentes, alcance, ANA, await revision(), { ...AJUSTES, ...a });
async function preparada(a: Partial<Ajustes> = {}) {
  expect((await guardar(a)).ok).toBe(true);
  const r = await simular(fuentes, ANA, await revision());
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}
const lista = async (filtros = {}, alcance = TODO) => listarResultado(fuentes, alcance, await leerFase1(), leerFiltrosFase1(filtros));
const deCo = async () => confirmar(fuentes, TODO, ANA, await revision());

const INICIO = "2027-02-16";
const cabeceras = (cookie?: string, origin = "http://localhost") => ({ host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.63.0.${n++ % 250}`, ...(cookie ? { cookie } : {}) });
async function sesionDe(rol: "admin" | "coordinador" | "lector") {
  const correo = `fase1.${rol}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `fase1.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  const res = await login(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify({ usuario: correo, clave: CLAVE }), headers: cabeceras() }));
  return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
}
const pedir = (ruta: string, metodo: string, cuerpo: object, cookie?: string, origin?: string) => new Request(`${BASE}/${ruta}`, { method: metodo, body: JSON.stringify(cuerpo), headers: cabeceras(cookie, origin) });
const verDetalle = (id: string, cookie: string) => persona(new Request(`${BASE}/persona/${id}`, { headers: cabeceras(cookie) }), { params: Promise.resolve({ id }) });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "fase1", CONVOCATORIA_ID: "jc-2027", CONVOCATORIA_CONFIG: CERRADAS, SESSION_SECRET: "x".repeat(48) });
  reiniciarEntorno();
  [admin, coordinador, consulta] = [await sesionDe("admin"), await sesionDe("coordinador"), await sesionDe("lector")];
}, 120_000);
afterEach(async () => {
  vi.restoreAllMocks();
  env.CONVOCATORIA_CONFIG = CERRADAS;
  reiniciarEntorno();
  const db = await getDb();
  await Promise.all([COLECCION, COL_DUPLICADOS, COL_FASE1, COL_RESULTADOS, COL_DECISIONES, participantes.COL_PARTICIPANTES, COL_AUDITORIA, COL_FASES].map((c) => db.collection(c).deleteMany({})));
});
afterAll(async () => { await cerrarDb(); await mongo.stop(); });

describe("evaluación", () => {
  const catalogo = new Map<string, Pregunta>(preguntasDeCriterios().map((q) => [q.id, q]));
  const con = (pais: PaisSlug, valores: Record<string, string | string[] | number | undefined>) => ({ pais, valores });

  it("compara notas de países con escalas distintas", () => {
    expect([aCien(5, { min: 1, max: 5 }), aCien(1, { min: 1, max: 12 }), aCien(5.5, { min: 1, max: 10 }), aCien(9, { min: 1, max: 5 })]).toEqual([100, 0, 50, 100]);
    expect(evaluar(NOTA, catalogo.get("promedio"), con("col", { promedio: 3 }), INICIO).puntos).toBe(30);
    expect(evaluar(NOTA, catalogo.get("promedio"), con("uy", { promedio: 12 }), INICIO).puntos).toBe(60);
    const desde: Criterio = { ...NOTA, grupo: "debe", puntos: 0, condicion: { tipo: "min", valor: 50 } };
    expect([3, 2.9].map((promedio) => evaluar(desde, catalogo.get("promedio"), con("col", { promedio }), INICIO).cumple)).toEqual([true, false]);
  });
  it("cuenta la edad al 16 de febrero de 2027", () => {
    const e = (fechaNacimiento: string) => evaluar(EDAD, catalogo.get("fechaNacimiento"), con("col", { fechaNacimiento }), INICIO);
    expect(e("2001-02-17")).toMatchObject({ cumple: true, texto: "25 años" });
    expect(e("2001-02-16")).toMatchObject({ cumple: false, texto: "26 años" });
  });
  it("sin respuesta, o si el país no hace la pregunta, no cumple y lo dice", () => {
    expect(evaluar(INTERNET, catalogo.get("internet"), con("col", {}), INICIO)).toMatchObject({ cumple: false, respondio: false, texto: "No respondió" });
    const ingles: Criterio = { ...INTERNET, pregunta: "ingles", condicion: { tipo: "opciones", opciones: ["avanzado"] } };
    expect(evaluar(ingles, catalogo.get("ingles"), con("uy", { ingles: "avanzado" }), INICIO)).toMatchObject({ cumple: false, texto: "No se pregunta en este país" });
  });
  it("en una pregunta de varias respuestas basta con una", () => {
    const k: Criterio = { ...INTERNET, pregunta: "ocupacion", condicion: { tipo: "opciones", opciones: ["estudio"] } };
    expect(evaluar(k, catalogo.get("ocupacion"), con("col", { ocupacion: ["trabajo", "estudio"] }), INICIO).cumple).toBe(true);
    expect(evaluar(k, catalogo.get("ocupacion"), con("col", { ocupacion: ["trabajo"] }), INICIO).cumple).toBe(false);
  });
  it("pasa quien cumple todo y llega al mínimo exacto; un criterio apagado no cuenta", () => {
    const r = { id: "x", pais: "col" as const, lugar: "col|bogota", valores: { internet: "si", fechaNacimiento: "2006-01-01", promedio: 5, horas: "menos5" } };
    expect(evaluarPersona({ ...AJUSTES, minimo: 60 }, catalogo, r, INICIO)).toMatchObject({ pasa: true, puntos: 60, corte: false });
    expect(evaluarPersona({ ...AJUSTES, minimo: 61 }, catalogo, r, INICIO)).toMatchObject({ pasa: false, corte: true, fallos: [] });
    const apagado = { criterios: [{ ...INTERNET, activo: false }, NOTA], minimo: 0 };
    expect(evaluarPersona(apagado, catalogo, { ...r, valores: { promedio: 5 } }, INICIO).pasa).toBe(true);
    expect(maximoPosible([NOTA, HORAS, { ...HORAS, activo: false }])).toBe(100);
  });
  it("sin criterios que sumen, el mínimo no deja a todos por fuera", () => {
    expect(evaluarPersona({ criterios: [INTERNET], minimo: 50 }, catalogo, { id: "x", pais: "col", lugar: "l", valores: { internet: "si" } }, INICIO).pasa).toBe(true);
  });
  it("de los datos sociodemográficos solo ofrece los ingresos, y nunca la pregunta que promete no descartar", () => {
    for (const id of ["genero", "poblaciones", "estrato", "vivienda", "conocimiento", "tipoDocumento"]) expect(catalogo.has(id)).toBe(false);
    expect(catalogo.get("internet")!.opciones.map((o) => o.id)).toEqual(["si", "no"]);
    expect([...catalogo.values()].filter((q) => q.sensible).map((q) => q.id)).toEqual(["ingresos"]);
  });
  it("los ingresos se eligen por rangos: en salarios mínimos en tres países y en dólares en Panamá", () => {
    const q = catalogo.get("ingresos")!;
    expect(q.paises).toEqual([...PAISES]);
    expect(q.opciones.filter((o) => !o.paises?.includes("pan")).map((o) => o.id)).toEqual(["menos1", "1a2", "mas2"]);
    expect(q.opciones.filter((o) => o.paises?.join() === "pan")).toHaveLength(5);
    const pasa = (pais: PaisSlug, ingresos?: string) => evaluar(INGRESOS, q, con(pais, { ingresos }), INICIO).cumple;
    expect([pasa("col", "menos1"), pasa("ecu", "1a2"), pasa("uy", "mas2"), pasa("pan", "usd_345"), pasa("col", "prefiero_no"), pasa("col")]).toEqual([true, true, false, false, false, false]);
  });
  it("avisa a quiénes deja por fuera un criterio sin que se note", () => {
    const q = catalogo.get("ingresos")!, avisos = (opciones: string[]) => avisosCriterio(q, { grupo: "debe", condicion: { tipo: "opciones", opciones } }).join(" ");
    expect(avisos([])).toBe("");
    expect(avisos(["menos1"])).toMatch(/existe en Panamá.*Prefiero no responder/);
    expect(avisos(["menos1", "usd_345", "prefiero_no"])).toBe("");
  });
  it("un dato sensible no puede sumar puntos: el total lo revelaría", () => {
    expect(erroresCriterio(INGRESOS, [...catalogo.values()])).toEqual({});
    expect(erroresCriterio({ ...INGRESOS, grupo: "suma", puntos: 10 }, [...catalogo.values()])).toHaveProperty("pregunta");
  });
});

describe("criterios", () => {
  it("empieza sin criterios y cada cambio que afecta quién pasa crea una versión", async () => {
    expect((await verFase1(fuentes, TODO)).vista).toMatchObject({ revision: 0, version: 0, ajustes: { criterios: [] } });
    expect(await guardar()).toEqual({ ok: true, version: 1 });
    expect(await guardar({ estimado: { "col|bogota": 10 } })).toEqual({ ok: true, version: 1 });
    expect(await guardar({ minimo: 70, estimado: { "col|bogota": 10 } })).toEqual({ ok: true, version: 2 });
    expect((await leerFase1()).historial.map((h) => [h.version, h.minimo, h.por])).toEqual([[1, 50, "Ana"], [2, 70, "Ana"]]);
  });
  it("si dos personas guardan a la vez, la segunda no pisa a la primera", async () => {
    await guardar();
    const r = await revision();
    const dos = await Promise.all([60, 70].map((minimo) => guardarAjustes(fuentes, TODO, ANA, r, { ...AJUSTES, minimo })));
    expect(dos.map((x) => x.ok).sort()).toEqual([false, true]);
    expect(await guardarAjustes(fuentes, TODO, ANA, 0, AJUSTES)).toMatchObject({ error: "conflicto" });
  });
  it("rechaza criterios mal armados", async () => {
    expect(await guardar({ criterios: [{ ...INTERNET, pregunta: "genero" }] })).toMatchObject({ error: "datos" });
    expect(await guardar({ criterios: [{ ...INTERNET, condicion: { tipo: "opciones", opciones: ["inventada"] } }] })).toMatchObject({ error: "datos" });
    expect(await guardar({ criterios: [{ ...NOTA, grupo: "debe", puntos: 0 }] })).toMatchObject({ error: "datos" });
    expect(await guardar({ criterios: [INTERNET, INTERNET] })).toMatchObject({ error: "datos" });
    expect(await guardar({ minimo: 101 })).toMatchObject({ error: "datos", mensaje: "El máximo posible es 100 puntos." });
  });
  it("quien solo ve Uruguay no recibe ni borra el estimado de los demás", async () => {
    await guardar({ estimado: { "col|bogota": 10, "uy|paysandu": 5 } });
    expect((await guardar({ estimado: { "uy|paysandu": 7, "col|bogota": 999 } }, SOLO_UY)).ok).toBe(true);
    expect((await leerFase1()).estimado).toEqual({ "col|bogota": 10, "uy|paysandu": 7 });
    expect((await verFase1(fuentes, SOLO_UY)).vista.lugares.every((l) => l.pais === "uy")).toBe(true);
  });
});

describe("simulación", () => {
  it("cuenta por ciudad y por motivo, sin las repetidas y sin pasar a nadie", async () => {
    const a = await inscrita("col"), b = await inscrita("col");
    await inscrita("col", { internet: false, fechaNacimiento: "1990-01-01" });
    await inscrita("uy", { promedio: 1, horas: "menos5" });
    await inscrita("ecu", { sede: "otra" });
    await guardarDecision({ ancla: a, version: 1, ids: [a, b], tipo: "misma", personas: [{ ids: [a, b], conserva: a }], por: "Ana", usuarioId: "a", creadoEn: new Date() });
    expect(await preparada({ estimado: { "col|bogota": 3 } })).toMatchObject({ total: 4, pasan: 2 });
    const f = await leerFase1(), r = resumir(f, await fuentes.inscripciones.lugares(), 0)!;
    expect(r).toMatchObject({ repetidas: 1, anterior: null, todo: { total: 4, pasan: 2, estimado: 3 } });
    expect(r.motivos.map((m) => [m.id, m.cuantos])).toEqual([["k1", 1], ["k2", 1], ["corte", 1]]);
    expect(r.paises.find((p) => p.pais === "ecu")!.ciudades).toMatchObject([{ nombre: "Otra ciudad", total: 1 }]);
    expect(await participantes.enFase(2)).toEqual([]);
  });
  it("avisa si cambian los criterios, entra alguien o se marca una repetida", async () => {
    const a = await inscrita(), b = await inscrita();
    await preparada();
    const viejo = async () => (await verFase1(fuentes, TODO)).vista.viejo;
    expect(await viejo()).toBeNull();
    await guardar({ estimado: { "col|bogota": 3 } });
    expect(await viejo()).toBeNull();
    await inscrita();
    expect(await viejo()).toBe("inscritos");
    await simular(fuentes, ANA, await revision());
    expect(await viejo()).toBeNull();
    await guardarDecision({ ancla: a, version: 1, ids: [a, b], tipo: "misma", personas: [{ ids: [a, b], conserva: a }], por: "Ana", usuarioId: "a", creadoEn: new Date() });
    expect(await viejo()).toBe("inscritos");
    await guardar({ minimo: 60 });
    expect(await viejo()).toBe("criterios");
  });

  it("usa la fecha de inicio de «Fases»: cambiarla cambia la edad y deja vieja la simulación", async () => {
    await inscrita("col", { fechaNacimiento: "2001-02-17" });
    const pasan = async () => (await leerFase1()).simulacion!.lugares["col|bogota"]!.pasan;
    await preparada();
    expect(await pasan()).toBe(1);
    // Las simulaciones hechas antes de tener «Fases» no guardaban la fecha: valían para el 16 de febrero.
    await (await getDb()).collection(COL_FASE1).updateOne({}, { $unset: { "simulacion.inicio": "" } });
    expect((await verFase1(fuentes, TODO)).vista.viejo).toBeNull();
    const { version, fases } = await leerFases();
    await guardarFases(version, fases.map((f) => (f.id === "f1" ? { ...f, inicio: "2027-02-17" } : f)), { en: new Date(), por: "Ana", usuarioId: "a", cambio: "", antes: fases });
    expect((await verFase1(fuentes, TODO)).vista).toMatchObject({ viejo: "fecha", inicio: "2027-02-17" });
    expect(await deCo()).toMatchObject({ ok: false, error: "vieja" });
    await simular(fuentes, ANA, await revision());
    expect(await pasan()).toBe(0);
  });
  it("compara con la anterior y solo guarda los resultados de la última", async () => {
    await inscrita(); await inscrita("col", { horas: "menos5", promedio: 3 });
    await preparada({ minimo: 20 });
    await preparada({ minimo: 80 });
    const f = await leerFase1();
    expect(resumir(f, await fuentes.inscripciones.lugares(), 0)!.todo).toMatchObject({ pasan: 1, antes: { total: 2, pasan: 2 } });
    const col = (await getDb()).collection(COL_RESULTADOS);
    expect([await col.countDocuments(), await col.countDocuments({ simulacion: f.simulacion!.id })]).toEqual([2, 2]);
  });
  it("dos simulaciones a la vez dejan una sola, completa", async () => {
    for (let i = 0; i < 5; i++) await inscrita();
    await guardar();
    const r = await revision();
    const dos = await Promise.all([simular(fuentes, ANA, r), simular(fuentes, ANA, r)]);
    expect(dos.filter((x) => x.ok)).toHaveLength(1);
    expect((await lista()).cuenta).toBe(5);
    expect(await (await getDb()).collection(COL_RESULTADOS).countDocuments()).toBe(5);
  });
  it("no simula sin criterios activos ni con un mínimo imposible", async () => {
    await guardar({ criterios: [{ ...INTERNET, activo: false }], minimo: 0 });
    expect(await simular(fuentes, ANA, await revision())).toMatchObject({ error: "datos" });
    await guardar({ criterios: [NOTA, HORAS], minimo: 90 });
    await guardar({ criterios: [NOTA, { ...HORAS, activo: false }], minimo: 90 });
    expect(await simular(fuentes, ANA, await revision())).toMatchObject({ error: "datos" });
  });
});

describe("resultado y cambios a mano", () => {
  it("ordena, filtra y explica cada decisión", async () => {
    const alta = await inscrita("col"), media = await inscrita("uy", { promedio: 6.5 }), sale = await inscrita("col", { internet: false });
    await preparada();
    expect((await lista()).filas.map((f) => [f.id, f.pasa, f.puntos])).toEqual([[alta, true, 100], [media, true, 70], [sale, false, 100]]);
    expect((await lista({ motivo: "k1" })).filas).toMatchObject([{ id: sale, motivo: "No cumple: acceso a internet" }]);
    expect((await lista({ pais: "uy", decision: "si" })).cuenta).toBe(1);
    expect((await lista({ ciudad: "col|bogota" })).cuenta).toBe(2);
    expect((await lista({}, SOLO_UY)).resumen).toMatchObject({ total: 1, pasan: 1 });
    const { radicado } = (await lista()).filas[0]!;
    expect((await lista({ q: radicado })).filas.map((f) => f.id)).toEqual([alta]);
    expect((await lista({ q: "nombre prueba" })).cuenta).toBe(3);
  });
  it("el cambio a mano pide motivo, se conserva al simular otra vez y se puede deshacer", async () => {
    const id = await inscrita("col", { internet: false });
    await preparada();
    expect(await decidir(TODO, ANA, { inscripcion: id, pasa: true, motivo: "corto" })).toMatchObject({ error: "datos" });
    expect(await decidir(TODO, ANA, { inscripcion: id, pasa: true, motivo: "Tiene internet en el colegio" })).toEqual({ ok: true });
    expect(await decidir(TODO, ANA, { inscripcion: id, pasa: true, motivo: "Otra persona dice lo mismo" })).toMatchObject({ error: "conflicto" });
    await simular(fuentes, ANA, await revision());
    expect((await lista({ mano: "si" })).filas).toMatchObject([{ id, pasa: true, aMano: true, motivo: "Tiene internet en el colegio" }]);
    expect(await verPersona(fuentes, TODO, id)).toMatchObject({ pasa: true, sistema: false, mano: { por: "Ana" } });
    expect(await decidir(TODO, ANA, { inscripcion: id, pasa: null, motivo: "" })).toEqual({ ok: true });
    expect((await lista()).filas).toMatchObject([{ pasa: false, aMano: false }]);
    expect(await (await getDb()).collection(COL_DECISIONES).countDocuments()).toBe(2);
  });
  it("tres decisiones a la vez sobre personas distintas quedan todas", async () => {
    const ids = [await inscrita(), await inscrita(), await inscrita()];
    await preparada();
    const r = await Promise.all(ids.map((inscripcion) => decidir(TODO, ANA, { inscripcion, pasa: false, motivo: "Pidió retirarse hoy" })));
    expect(r.every((x) => x.ok)).toBe(true);
    expect((await lista()).resumen).toMatchObject({ pasan: 0, aMano: 3 });
  });
  it("nadie cambia a una persona de un país que no ve", async () => {
    const id = await inscrita("col");
    await preparada();
    expect(await decidir(SOLO_UY, ANA, { inscripcion: id, pasa: false, motivo: "No debería poder" })).toMatchObject({ error: "no_encontrado" });
    expect(await verPersona(fuentes, SOLO_UY, id)).toBeNull();
  });
});

describe("confirmación", () => {
  it("pasa a la fase 2 a quien queda en «Pasa» y bloquea todo", async () => {
    const pasa = await inscrita(), sale = await inscrita("col", { internet: false }), aMano = await inscrita("uy", { internet: false });
    await preparada();
    await decidir(TODO, ANA, { inscripcion: aMano, pasa: true, motivo: "Tiene internet en el colegio" });
    expect(await deCo()).toMatchObject({ ok: true, pasan: 2, total: 3 });
    expect((await participantes.enFase(2)).sort()).toEqual([pasa, aMano].sort());
    expect((await verFase1(fuentes, TODO)).vista.confirmada).toMatchObject({ por: "Ana", lista: true });
    expect(await guardar({ minimo: 10 })).toMatchObject({ error: "confirmada" });
    expect(await simular(fuentes, ANA, await revision())).toMatchObject({ error: "confirmada" });
    expect(await decidir(TODO, ANA, { inscripcion: sale, pasa: true, motivo: "Después de confirmar" })).toMatchObject({ error: "confirmada" });
    expect(await deCo()).toMatchObject({ error: "conflicto" });
  });
  it("no confirma sin simulación, con una vieja, sin los cuatro países ni con un país abierto o programado", async () => {
    await inscrita();
    expect(await deCo()).toMatchObject({ error: "sin_simulacion" });
    await preparada();
    expect(await confirmar(fuentes, SOLO_UY, ANA, await revision())).toMatchObject({ error: "alcance" });
    env.CONVOCATORIA_CONFIG = JSON.stringify({ ...JSON.parse(CERRADAS), uy: { estado: "abierta" } });
    reiniciarEntorno();
    expect(await deCo()).toMatchObject({ error: "abiertos" });
    expect((await verFase1(fuentes, TODO)).vista.abiertos).toMatchObject([{ pais: "uy" }]);
    env.CONVOCATORIA_CONFIG = CERRADAS;
    reiniciarEntorno();
    await inscrita();
    expect(await deCo()).toMatchObject({ error: "vieja" });
    expect(await participantes.enFase(2)).toEqual([]);
  });
  it("si alguien decide mientras otra persona confirma, no confirma lo que no vio", async () => {
    const id = await inscrita();
    await preparada();
    const vista = await revision();
    await decidir(TODO, ANA, { inscripcion: id, pasa: false, motivo: "Pidió retirarse hoy" });
    expect(await confirmar(fuentes, TODO, ANA, vista)).toMatchObject({ error: "conflicto" });
  });
  it("si se corta a la mitad, repetirla la termina sin duplicar", async () => {
    await inscrita(); await inscrita();
    await preparada();
    const corte = vi.spyOn(participantes, "pasarAFase").mockRejectedValueOnce(new Error("se cayó"));
    await expect(deCo()).rejects.toThrow("se cayó");
    corte.mockRestore();
    expect((await verFase1(fuentes, TODO)).vista.confirmada).toMatchObject({ lista: false });
    expect(await deCo()).toMatchObject({ ok: true, pasan: 2 });
    expect(await participantes.enFase(2)).toHaveLength(2);
  });
});

describe("rutas y permisos", () => {
  it("consulta mira, coordinación trabaja en lo suyo, y todo queda registrado", async () => {
    const id = await inscrita("uy"), ajena = await inscrita("col");
    for (const [ruta, f, m] of [["criterios", criterios, "PUT"], ["simular", simularRuta, "POST"], ["decision", decisionRuta, "POST"], ["confirmar", confirmarRuta, "POST"]] as const) {
      expect((await f(pedir(ruta, m, { revision: 0 }))).status).toBe(401);
      expect((await f(pedir(ruta, m, { revision: 0 }, consulta))).status).toBe(403);
      expect((await f(pedir(ruta, m, { revision: 0 }, admin, "https://otro.sitio"))).status).toBe(403);
    }
    expect((await criterios(pedir("criterios", "PUT", { revision: 0, ajustes: AJUSTES }, coordinador))).status).toBe(200);
    const sim = await simularRuta(pedir("simular", "POST", { revision: 1 }, coordinador));
    expect([sim.status, await sim.json()]).toEqual([200, { ok: true }]);
    expect((await decisionRuta(pedir("decision", "POST", { id, pasa: false, motivo: "Pidió retirarse hoy" }, coordinador))).status).toBe(200);
    expect((await decisionRuta(pedir("decision", "POST", { id: ajena, pasa: false, motivo: "Pidió retirarse hoy" }, coordinador))).status).toBe(404);
    expect((await confirmarRuta(pedir("confirmar", "POST", { revision: await revision() }, coordinador))).status).toBe(403);
    expect((await confirmarRuta(pedir("confirmar", "POST", { revision: await revision() }, admin))).status).toBe(200);
    const acciones = (await (await getDb()).collection(COL_AUDITORIA).find({ accion: /^fase1/ }).sort({ _id: 1 }).toArray()).map((a) => a.accion);
    expect(acciones).toEqual([...Array(4).fill("fase1_denegado"), "fase1_criterios", "fase1_simulada", "fase1_decision", "fase1_confirmada"]);
    expect(JSON.stringify(await (await getDb()).collection(COL_AUDITORIA).find().toArray())).not.toContain("retirarse");
  });
  it("los datos sensibles solo salen para administración", async () => {
    const id = await inscrita("uy");
    await preparada();
    const [a, c] = await Promise.all([verDetalle(id, admin), verDetalle(id, coordinador)].map(async (r) => (await r).json()));
    expect(a.sensibles[0]).toMatchObject({ nombre: expect.any(String), valor: expect.stringMatching(/\S/) });
    expect(c.sensibles).toBeNull();
    expect((await verDetalle("no-es-un-id", admin)).status).toBe(404);
  });
  it("quien no ve datos sensibles no sabe quién salió por sus ingresos", async () => {
    const id = await inscrita("uy", { ingresos: "mas2", internet: false }), otra = await inscrita("uy", { ingresos: "menos1", internet: false });
    await preparada({ criterios: [INTERNET, INGRESOS], minimo: 0 });
    const motivo = async (alcance: Alcance) => (await lista({}, alcance)).filas.find((f) => f.id === id)!.motivo;
    expect(await motivo(TODO)).toBe("No cumple: acceso a internet. No cumple: ingresos del hogar");
    expect(await motivo(SOLO_UY)).toBe("No cumple: acceso a internet. No cumple un criterio con datos reservados");
    expect((await lista({ motivo: "k5" })).filas.map((f) => f.id)).toEqual([id]);
    expect((await lista({ motivo: "k5" }, SOLO_UY)).cuenta).toBe(0);
    for (const x of [id, otra]) {
      const d = await verPersona(fuentes, SOLO_UY, x);
      expect(d!.debe.map((k) => k.nombre)).toEqual(["Acceso a internet"]);
      expect(JSON.stringify(d)).not.toMatch(/ingresos|salario/i);
    }
    const html = renderToStaticMarkup(await Fase1({ fuentes, alcance: SOLO_UY, filtros: leerFiltrosFase1({ paso: "3" }), gestiona: false, exporta: false }));
    expect(html).not.toMatch(/ingresos del hogar/i);
  });
  it("solo administración exporta, sin fórmulas ni datos sensibles", async () => {
    await inscrita("uy", { nombres: "=HYPERLINK(1)" });
    await preparada();
    const bajar = (cookie: string) => exportar(new Request(`${BASE}/exportar?formato=csv&decision=si`, { headers: cabeceras(cookie) }));
    expect((await bajar(coordinador)).status).toBe(403);
    const texto = await (await bajar(admin)).text();
    expect(texto).toContain("'=HYPERLINK");
    expect(texto).toContain("Pasa");
    expect(texto.toLowerCase()).not.toContain("femenino");
  });
  it("la pantalla muestra a cada rol lo suyo", async () => {
    await inscrita("uy"); await inscrita("col", { internet: false });
    const ver = async (paso: string, alcance: Alcance, gestiona: boolean, exporta = false) => renderToStaticMarkup(await Fase1({ fuentes, alcance, filtros: leerFiltrosFase1({ paso }), gestiona, exporta }));
    expect(await ver("1", TODO, true)).toContain("Todavía no hay criterios");
    expect(await ver("2", TODO, true)).toContain("Todavía no hay una simulación");
    await preparada();
    const html = await ver("3", TODO, true, true);
    expect(html).toMatch(/chip c-si">Pasa/);
    expect(html).toMatch(/chip c-mal">No pasa/);
    expect(html).toContain("Confirmar fase 1");
    const lectura = await ver("3", SOLO_UY, false);
    expect(lectura).toContain("Tu rol puede consultar esta fase");
    expect(lectura).not.toContain("Confirmar fase 1");
    expect(lectura).not.toContain(`Nombre${n} `);
    expect(await ver("2", SOLO_UY, false)).not.toContain("Colombia");
  });
});
