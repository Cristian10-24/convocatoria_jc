// Entrevistas: propuesta de jornadas, cambios en la agenda, permisos y calificación de los jurados. MongoDB en memoria.
import ExcelJS from "exceljs";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { GET as excelApi } from "@/app/api/admin/seleccion/entrevistas/exportar/route";
import { GET as pdfApi } from "@/app/api/admin/seleccion/entrevistas/pdf/route";
import { POST as agendaApi } from "@/app/api/admin/seleccion/entrevistas/route";
import { GET as hojaApi } from "@/app/api/jurado/[n]/pdf/route";
import { GET as tablaApi, POST as juradoApi } from "@/app/api/jurado/[n]/route";
import type { Rol } from "@/modules/auth/config/roles";
import { crearUsuario, iniciarSesion } from "@/modules/auth/service";
import { nombreCookie } from "@/modules/auth/sesion";
import { enJornada, tramos } from "@/modules/entrevistas/agenda";
import { configInicial, PRINCIPALES, type Puesto } from "@/modules/entrevistas/config";
import { excelDePanel } from "@/modules/entrevistas/exportar";
import { rutaFicha } from "@/modules/entrevistas/components/ruta";
import { leerFicha } from "@/modules/ficha/config";
import { entrevistasDe } from "@/modules/entrevistas/ficha";
import { hacerJurado, misCambios, verMisJornadas, verTabla, type Op } from "@/modules/entrevistas/jurado";
import { filaDe, VACIOS, type Campo } from "@/modules/entrevistas/notas";
import { COL_NOTAS, guardarAgenda, leerAgenda, leerNotas, type Nota } from "@/modules/entrevistas/repository";
import { cambiarAgenda, contexto, filasDe, hojasViejas, huellaDe, porRevisar, proponerPara, sinTurno } from "@/modules/entrevistas/service";
import { ANA, ANTES, conJornada, DESPUES, DURANTE, en, equipo, FASE, fuente, id, jid, mundo, persona, TODO } from "./entrevistas-datos";

let mongo: MongoMemoryServer;
const env = process.env as Record<string, string | undefined>;
const hacer = async (a: object, ahora = ANTES, alcance = TODO) => cambiarAgenda(fuente, alcance, ANA, { revision: (await leerAgenda()).revision, ...a } as never, ahora);
let k = 0;
const op = (persona: string, campo: Campo, valor: string | number, base: string | number = typeof valor === "number" ? 0 : "", puesto: Puesto = "cap", ahora = DURANTE): Op => ({ id: `cambio-${++k}`, persona, puesto, campo, valor, base, en: ahora });
const anota = (jurado: number, ops: Op[], ahora = DURANTE) => hacerJurado(fuente, { id: jid(jurado), nombre: `Jurado ${jurado}` }, 1, { accion: "notas", ops }, ahora);
const yo = (jurado: number, a: object, ahora = DURANTE) => hacerJurado(fuente, { id: jid(jurado), nombre: `Jurado ${jurado}` }, 1, a as never, ahora);
const de = async (persona: string, puesto: Puesto = "cap") => (await leerNotas({ persona })).find((n) => n.puesto === puesto);
/** Las tres notas de los tres puestos que suman, para esas personas. */
const calificar = async (ids: string[], v = 4, desde = 0) => { for (const [i, puesto] of PRINCIPALES.entries()) for (let x = 0; x < ids.length; x += 8) expect(await anota(desde + i, ids.slice(x, x + 8).flatMap((p) => (["p1", "p2", "p3"] as const).map((c) => op(p, c, v, 0, puesto))))).toMatchObject({ ok: true }); };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "entrevistas_test", SESSION_SECRET: "secreto-de-sesion-para-pruebas-0123456789", NODE_ENV: "test" });
  reiniciarEntorno();
});
afterAll(async () => { await cerrarDb(); await mongo?.stop(); });
beforeEach(async () => {
  const db = await getDb();
  await Promise.all((await db.listCollections().toArray()).filter((c) => c.name.startsWith("ent_")).map((c) => db.collection(c.name).deleteMany({})));
  mundo.gente = []; mundo.cuentas = mundo.cuentas.map((c) => ({ ...c, activo: true }));
});

describe("La propuesta", () => {
  const proponer = async (alcance = TODO, ahora = ANTES) => hacer({ accion: "proponer", huella: huellaDe(proponerPara(await contexto(fuente, ahora), alcance)) }, ahora, alcance);
  it("arma los turnos de siempre: once de 20 minutos con un descanso", () => {
    const c = configInicial(FASE), m = tramos(c, c.m), t = tramos(c, c.t);
    expect([m[0]!.hora, m[4]!.fin, m[5]!.hora, m[10]!.fin]).toEqual(["08:40", "10:20", "10:40", "12:40"]);
    expect([t[0]!.hora, t[4]!.fin, t[5]!.hora, t[10]!.fin]).toEqual(["14:00", "15:40", "16:00", "18:00"]);
  });
  it("egresados en la mañana y colegio en la tarde, por ciudad, cuatro por turno y nadie dos veces", async () => {
    for (let i = 0; i < 100; i++) persona(i, i % 2 ? {} : { egresado: false, grado: "11.°" });
    for (let i = 100; i < 130; i++) persona(i, { pais: "uy", lugar: "uy|colonia", ciudad: "Colonia" });
    persona(200, { repetida: true });
    expect(await proponer()).toMatchObject({ ok: true });
    const { jornadas } = await leerAgenda(), g = new Map(mundo.gente.map((p) => [p.id, p])), vistos = jornadas!.flatMap(enJornada);
    expect(vistos).toHaveLength(130);
    expect(new Set(vistos).size).toBe(130);
    for (const j of jornadas!) {
      for (const p of enJornada(j)) { expect(g.get(p)!.pais).toBe(j.pais); expect(g.get(p)!.egresado).toBe(j.horario === "m"); }
      for (const p of j.paneles) for (const t of p.turnos) expect(t.length).toBeLessThanOrEqual(4);
    }
    expect(new Set(jornadas!.map((j) => j.dia + j.horario)).size).toBe(jornadas!.length);
    expect(jornadas!.map((j) => j.codigo).sort()).toEqual(expect.arrayContaining([expect.stringMatching(/^G\d+BOG$/), expect.stringMatching(/^G\d+URY$/)]));
  });
  it("si las tardes no alcanzan, colegio va en la mañana; si no hay días, queda sin turno con su motivo", async () => {
    await guardarAgenda({ ...(await leerAgenda()), config: { ...configInicial(FASE), dias: ["2027-02-24"], pan: 1 } }, "Ana", new Date(ANTES));
    for (let i = 0; i < 100; i++) persona(i, { egresado: false });
    await proponer();
    const { jornadas, sin } = await leerAgenda();
    expect(jornadas!.map((j) => [j.horario, j.publico])).toEqual(expect.arrayContaining([["m", "col"], ["t", "col"]]));
    expect(Object.values(sin)).toHaveLength(100 - jornadas!.flatMap(enJornada).length);
    expect(sinTurno(await contexto(fuente, ANTES), TODO).every((x) => x.motivo === "lleno")).toBe(true);
  });
  it("no guarda si cambió desde que se vio, ni dos veces si varias personas la aprueban a la vez", async () => {
    for (let i = 0; i < 8; i++) persona(i);
    expect(await hacer({ accion: "proponer", huella: "otra" })).toMatchObject({ ok: false, error: "conflicto" });
    const huella = huellaDe(proponerPara(await contexto(fuente, ANTES), TODO)), { revision } = await leerAgenda();
    const r = await Promise.all([1, 2, 3, 4].map(() => cambiarAgenda(fuente, TODO, ANA, { accion: "proponer", revision, huella }, ANTES)));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect((await leerAgenda()).jornadas!.flatMap(enJornada)).toHaveLength(8);
  });
  it("Coordinación solo propone y cambia lo de sus países", async () => {
    for (let i = 0; i < 8; i++) persona(i);
    for (let i = 10; i < 18; i++) persona(i, { pais: "uy", lugar: "uy|colonia" });
    const UY = { paises: ["uy"] as PaisSlug[] }, COL = { paises: ["col"] as PaisSlug[] };
    await proponer(UY);
    expect((await leerAgenda()).jornadas!.map((j) => j.pais)).toEqual(["uy"]);
    await proponer(COL);
    const { jornadas } = await leerAgenda(), col = jornadas!.find((j) => j.pais === "col")!;
    expect(new Set(jornadas!.map((j) => j.dia + j.horario)).size).toBe(2);
    expect(await hacer({ accion: "quitar", n: col.n, id: id(0) }, ANTES, UY)).toMatchObject({ ok: false, error: "no_encontrado" });
    expect(await hacer({ accion: "eliminar", n: col.n }, ANTES, UY)).toMatchObject({ ok: false, error: "no_encontrado" });
  });
  it("con 3.000 personas tarda poco y cabe en un documento", async () => {
    const dias = Array.from({ length: 20 }, (_, i) => `2027-03-${String(i + 1).padStart(2, "0")}`);
    await guardarAgenda({ ...(await leerAgenda()), config: { ...configInicial(FASE), dias } }, "Ana", new Date(ANTES));
    for (let i = 0; i < 3000; i++) persona(i, i % 2 ? {} : { egresado: false });
    const t = Date.now();
    expect(await proponer()).toMatchObject({ ok: true });
    expect(Date.now() - t).toBeLessThan(4000);
    expect((await leerAgenda()).jornadas!.flatMap(enJornada)).toHaveLength(3000);
  });
});

describe("Cambios en la agenda", () => {
  it("mover: sube la versión de las dos hojas y avisa a quien ya la imprimió", async () => {
    await conJornada(60);
    await yo(0, { accion: "imprimi", v: 1 }, ANTES);
    expect(await hacer({ accion: "mover", id: id(0), de: 1, n: 1, p: 1, s: 6 })).toMatchObject({ ok: true });
    const j = (await leerAgenda()).jornadas![0]!;
    expect(j.paneles.map((p) => p.v)).toEqual([2, 2]);
    expect(j.paneles[1]!.turnos[5]).toContain(id(0));
    expect(enJornada(j).filter((x) => x === id(0))).toHaveLength(1);
    expect(hojasViejas(await contexto(fuente, ANTES), j, 0)).toMatchObject([{ puesto: "cap", v: 1 }]);
    expect((await verTabla(fuente, jid(0), 1, ANTES))!.cambios).toEqual(["Nombre 0 Apellido 0 salió del turno G1-P1S1."]);
    await hacer({ accion: "mover", id: id(59), de: 1, n: 1, p: 0, s: 1 });
    const t = (await verTabla(fuente, jid(0), 1, ANTES))!;
    expect(t.cambios).toHaveLength(2);
    expect(t.personas.filter((p) => p.nueva).map((p) => p.id)).toEqual([id(59)]);
  });
  it("un turno lleno no recibe más, ni cuando dos personas lo piden a la vez", async () => {
    await conJornada(43); persona(90); persona(91);
    expect(await hacer({ accion: "mover", id: id(90), de: null, n: 1, p: 0, s: 1 })).toMatchObject({ ok: false, error: "conflicto" });
    const { revision } = await leerAgenda(), r = await Promise.all([90, 91].map((n) => cambiarAgenda(fuente, TODO, ANA, { accion: "mover", revision, id: id(n), de: null, n: 1, p: 0, s: 11 }, ANTES)));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect((await leerAgenda()).jornadas![0]!.paneles[0]!.turnos[10]).toHaveLength(4);
  });
  it("con el turno empezado o con notas nadie sale, y la jornada no se elimina", async () => {
    await conJornada();
    expect(await hacer({ accion: "quitar", n: 1, id: id(0) }, DURANTE)).toMatchObject({ ok: false, error: "conflicto" });
    await anota(0, [op(id(40), "p1", 3)]);
    expect(await hacer({ accion: "quitar", n: 1, id: id(40) }, DURANTE)).toMatchObject({ ok: false, mensaje: expect.stringContaining("Ya tiene notas") });
    expect(await hacer({ accion: "eliminar", n: 1 }, ANTES)).toMatchObject({ ok: false, error: "conflicto" });
  });
  it("quien no asistió se puede reprogramar y conserva la constancia de la primera fecha", async () => {
    await conJornada(8);
    await anota(3, [op(id(0), "pre", "no", "", "sop")]);
    expect(sinTurno(await contexto(fuente, DURANTE), TODO).map((x) => [x.p.id, x.motivo])).toEqual([[id(0), "falto"]]);
    expect(await hacer({ accion: "crear", pais: "col", dia: "2027-02-27", horario: "m", ciudades: ["col|bogota"], publico: "bac", paneles: 1 }, DURANTE)).toMatchObject({ ok: true, n: 2 });
    expect(await hacer({ accion: "mover", id: id(0), de: 1, n: 2, p: 0, s: 1 }, DURANTE)).toMatchObject({ ok: true });
    const { jornadas } = await leerAgenda();
    expect(jornadas!.map((j) => enJornada(j).includes(id(0)))).toEqual([true, true]);
    expect((await de(id(0), "sop"))!.pre).toBe("no");
  });
  it("un jurado solo está en un puesto de la jornada y necesita cuenta activa", async () => {
    await conJornada();
    const pon = (e: object) => hacer({ accion: "equipo", n: 1, p: 1, enlace: "https://video.ejemplo/1", equipo: { ...equipo(4), ...e } });
    expect(await pon({ j1: [jid(0)] })).toMatchObject({ ok: false, mensaje: expect.stringContaining("Panel 1") });
    expect(await pon({ j1: [jid(4)] })).toMatchObject({ ok: false, mensaje: expect.stringContaining("dos puestos") });
    mundo.cuentas = mundo.cuentas.map((c) => (c.id === jid(9) ? { ...c, activo: false } : c));
    expect(await pon({ j1: [jid(9)] })).toMatchObject({ ok: false });
    expect(await pon({ j1: [jid(8), jid(5)] })).toMatchObject({ ok: true });
  });
  it("las preguntas no cambian después de la primera nota; los turnos, cuando ya hay jornadas", async () => {
    await conJornada();
    const c = configInicial(FASE), otras = c.preguntas.map((q) => ({ ...q, texto: `${q.texto} Otra.` }));
    expect(await hacer({ accion: "configurar", config: { ...c, preguntas: otras } })).toMatchObject({ ok: true });
    expect((await leerAgenda()).jornadas![0]!.paneles[0]!.v).toBe(2);
    expect(await hacer({ accion: "configurar", config: { ...c, preguntas: otras, dur: 15 } })).toMatchObject({ ok: false, error: "conflicto" });
    await anota(0, [op(id(0), "p1", 3)]);
    expect(await hacer({ accion: "configurar", config: c })).toMatchObject({ ok: false, error: "conflicto" });
  });
});

describe("La tabla del jurado", () => {
  it("cada uno ve solo su panel; el correo y el celular, solo el Soporte; nadie ve las notas de los demás", async () => {
    await conJornada();
    await anota(1, [op(id(0), "p1", 5, 0, "j1"), op(id(0), "com", "Muy buena", "", "j1")]);
    const cap = JSON.stringify(await verTabla(fuente, jid(0), 1, DURANTE)), sop = JSON.stringify(await verTabla(fuente, jid(3), 1, DURANTE));
    expect(cap).not.toContain("prueba.test"); expect(cap).not.toContain("+57"); expect(cap).not.toContain("Muy buena"); expect(cap).not.toContain("Apellido 50");
    expect(sop).toContain("persona0@prueba.test"); expect(sop).toContain("+57 300 000 0000"); expect(sop).not.toContain("Muy buena"); expect(sop).not.toContain("persona50@");
    expect((await verTabla(fuente, jid(0), 1, DURANTE))!.notas[id(0)]!.p1).toBe(0);
    expect(await verTabla(fuente, jid(9), 1, DURANTE)).toBeNull();
    expect((await verMisJornadas(fuente, jid(5), DURANTE)).jornadas).toMatchObject([{ codigo: "G1BOG", p: 1, puesto: "j1", abre: true }]);
  });
  it("el puntaje es la suma de los tres sobre 45, por 100; el Soporte no suma", async () => {
    await conJornada(8);
    await calificar([id(0)], 4);
    await anota(3, [op(id(0), "p1", 1, 0, "sop"), op(id(0), "pre", "si", "", "sop")]);
    const c = await contexto(fuente, DESPUES), f = filasDe(c, c.agenda.jornadas![0]!, 0);
    expect(f[0]!.fila).toMatchObject({ estado: "ok", total: 36, puntaje: 80, promedio: 4 });
    expect(f[1]!.fila).toMatchObject({ estado: "inc", puntaje: null, falta: "Falta Capitán, Jurado 1 y Jurado 2" });
    expect(filaDe({ cap: { ...VACIOS, p1: 4, p2: 4, p3: 4 }, j1: { ...VACIOS, p1: 4 }, j2: { ...VACIOS, p1: 4, p2: 4 } }, { empezo: true, paso: true }).falta).toBe("Falta Jurado 1 (pregunta 2 y 3) y Jurado 2 (pregunta 3)");
  });
  it("ocho jurados califican a la vez a 88 personas: no se pierde ni se cruza ninguna nota", async () => {
    await conJornada();
    const puestos = ["cap", "j1", "j2", "sop"] as const, valor = (n: number, p: number, q: number) => 1 + ((n + p * 2 + q) % 5);
    await Promise.all(Array.from({ length: 8 }, async (_, u) => {
      const p = u >> 2, i = u % 4, ops = Array.from({ length: 44 }, (_x, x) => p * 44 + x).flatMap((n) => (["p1", "p2", "p3"] as const).map((c, q) => op(id(n), c, valor(n, i, q), 0, puestos[i])));
      const tandas = Array.from({ length: Math.ceil(ops.length / 25) }, (_t, t) => ops.slice(t * 25, t * 25 + 25));
      // Cada envío sale dos veces, como cuando la respuesta se pierde y el equipo vuelve a intentar.
      for (const t of tandas) for (const r of await Promise.all([anota(u, t), anota(u, t)])) expect(r).toMatchObject({ ok: true, ops: t.map((o) => ({ id: o.id, queda: "guardada" })) });
    }));
    const notas = await (await getDb()).collection<Nota>(COL_NOTAS).find().toArray();
    expect(notas).toHaveLength(88 * 4);
    for (const n of notas) {
      const quien = parseInt(n.persona, 16), i = puestos.indexOf(n.puesto);
      expect([n.p1, n.p2, n.p3]).toEqual([0, 1, 2].map((q) => valor(quien, i, q)));
      expect(n.cambios).toHaveLength(3);
      expect(n.cambios.every((c) => !c.pendiente && c.por === jid(n.panel * 4 + i))).toBe(true);
    }
  }, 60_000);
  it("dos ventanas con la misma cuenta: la segunda nota no pisa la primera, y se elige cuál queda", async () => {
    await conJornada();
    await anota(0, [op(id(0), "p1", 3)]);
    const tarde = op(id(0), "p1", 5);
    expect(await anota(0, [tarde])).toMatchObject({ ops: [{ queda: "distinta" }] });
    expect((await verTabla(fuente, jid(0), 1, DURANTE))!.choques).toMatchObject([{ id: tarde.id, hay: 3, llego: 5 }]);
    expect((await de(id(0)))!.p1).toBe(3);
    expect(await yo(0, { accion: "decidir", persona: id(0), puesto: "cap", id: tarde.id, usar: true })).toEqual({ ok: true });
    expect((await de(id(0)))!.p1).toBe(5);
    expect((await verTabla(fuente, jid(0), 1, DURANTE))!.choques).toEqual([]);
    expect(await yo(0, { accion: "decidir", persona: id(0), puesto: "cap", id: tarde.id, usar: true })).toMatchObject({ ok: false });
    expect((await misCambios(fuente, jid(0), 1))!.map((c) => [c.de, c.a])).toEqual(expect.arrayContaining([[0, 3], [3, 5]]));
  });
  it("si el equipo cambió mientras un jurado estaba sin conexión, sus notas llegan para revisar y no se pierden", async () => {
    await conJornada();
    await anota(0, [op(id(0), "p1", 3)]);
    expect(await hacer({ accion: "equipo", n: 1, p: 0, enlace: "https://video.ejemplo/0", equipo: { ...equipo(0), cap: [jid(8)] } }, DURANTE)).toMatchObject({ ok: true });
    const tarde = op(id(1), "p1", 4);
    expect(await anota(0, [tarde])).toMatchObject({ ok: true, ops: [{ queda: "revisar" }] });
    expect(await verTabla(fuente, jid(0), 1, DURANTE)).toBeNull();
    // El nuevo Capitán conserva lo que ya estaba.
    expect((await verTabla(fuente, jid(8), 1, DURANTE))!.notas[id(0)]!.p1).toBe(3);
    const r = porRevisar(await contexto(fuente, DURANTE), 1);
    expect(r).toMatchObject([{ persona: id(1), puesto: "cap", a: 4, pendiente: "ajena", nombre: "Jurado 0" }]);
    expect(await hacer({ accion: "revisar", n: 1, p: 0, persona: id(1), puesto: "cap", id: r[0]!.id, usar: true }, DURANTE)).toMatchObject({ ok: true });
    expect((await de(id(1)))!.p1).toBe(4);
  });
  it("una nota de alguien que ya salió del panel también se recibe", async () => {
    await conJornada(60);
    // Se calificó sin conexión en la mañana, cuando el equipo organizador ya había movido a la persona.
    await hacer({ accion: "mover", id: id(40), de: 1, n: 1, p: 1, s: 8 });
    expect(await anota(0, [op(id(40), "p1", 4)])).toMatchObject({ ops: [{ queda: "revisar" }] });
    expect(porRevisar(await contexto(fuente, DURANTE), 1)).toHaveLength(1);
    expect(await hacer({ accion: "revisar", n: 1, p: 0, persona: id(40), puesto: "cap", id: porRevisar(await contexto(fuente, DURANTE), 1)[0]!.id, usar: true }, DURANTE)).toMatchObject({ ok: false });
    expect(await anota(0, [op(id(59), "p1", 4)])).toMatchObject({ ops: [{ queda: "no" }] });
  });
  it("con la jornada cerrada lo que llega queda para revisar; se puede abrir otra vez", async () => {
    await conJornada(4);
    await calificar([0, 1, 2, 3].map(id));
    expect(await hacer({ accion: "cerrar", n: 1 }, DURANTE)).toMatchObject({ ok: false });
    expect(await hacer({ accion: "cerrar", n: 1 }, DESPUES)).toMatchObject({ ok: true });
    expect(await anota(0, [op(id(0), "p1", 5, 4)], DESPUES)).toMatchObject({ ops: [{ queda: "revisar" }] });
    expect((await de(id(0)))!.p1).toBe(4);
    expect(await yo(0, { accion: "terminar" }, DESPUES)).toMatchObject({ ok: false });
    expect(await hacer({ accion: "abrir", n: 1 }, DESPUES)).toMatchObject({ ok: true });
    expect(await anota(0, [op(id(0), "p1", 5, 4)], DESPUES)).toMatchObject({ ops: [{ queda: "guardada" }] });
  });
  it("cada puesto escribe solo lo suyo: ni la disponibilidad ni la asistencia de otro", async () => {
    await conJornada();
    expect((await anota(3, [op(id(0), "com", "x", "", "cap")]))).toMatchObject({ ops: [{ queda: "no" }] });
    expect((await anota(0, [op(id(0), "pre", "si", "", "cap")]))).toMatchObject({ ops: [{ queda: "revisar" }] });
    expect((await anota(1, [op(id(0), "p1", 4, 0, "cap")]))).toMatchObject({ ops: [{ queda: "no" }] });
    expect((await anota(4, [op(id(0), "p1", 4, 0, "cap")]))).toMatchObject({ ops: [{ queda: "no" }] });
    expect(await de(id(0), "j1")).toBeUndefined();
  });
  it("el Soporte cubre a quien no se conecta, y al devolver la tabla las notas quedan", async () => {
    await conJornada(8);
    await verTabla(fuente, jid(0), 1, DURANTE); await verTabla(fuente, jid(1), 1, DURANTE);
    expect((await verTabla(fuente, jid(3), 1, DURANTE))!.falta).toMatchObject({ puesto: "j2" });
    expect(await yo(3, { accion: "sustituir", puesto: "cap" })).toMatchObject({ ok: false });
    await anota(3, (["p1", "p2", "p3"] as const).map((c) => op(id(0), c, 4, 0, "sop")));
    expect(await yo(3, { accion: "sustituir", puesto: "j2" })).toMatchObject({ ok: true });
    expect(await de(id(0), "j2")).toMatchObject({ p1: 4, p2: 4, p3: 4 });
    expect(await anota(3, [op(id(1), "p1", 5, 0, "j2")])).toMatchObject({ ops: [{ queda: "guardada" }] });
    expect(await yo(3, { accion: "devolver" })).toMatchObject({ ok: true });
    expect((await verTabla(fuente, jid(2), 1, DURANTE))!.notas[id(1)]!.p1).toBe(5);
    expect(await anota(3, [op(id(1), "p2", 5, 0, "j2")])).toMatchObject({ ops: [{ queda: "revisar" }] });
  });
  it("terminar pide todas las notas, menos las de quien no asistió; se puede seguir editando", async () => {
    await conJornada(3);
    expect(await yo(0, { accion: "terminar" })).toMatchObject({ ok: false, mensaje: "Faltan 3 personas por completar." });
    await calificar([id(0), id(1)]);
    await anota(3, [op(id(0), "pre", "si", "", "sop"), op(id(1), "pre", "si", "", "sop"), op(id(2), "pre", "no", "", "sop")]);
    expect(await yo(0, { accion: "terminar" })).toMatchObject({ ok: true });
    expect(await yo(3, { accion: "terminar" })).toMatchObject({ ok: true });
    expect((await verTabla(fuente, jid(0), 1, DURANTE))!.terminada).toBeTruthy();
    await yo(0, { accion: "seguir" });
    expect((await verTabla(fuente, jid(0), 1, DURANTE))!.terminada).toBeNull();
  });
  it("antes de que se conecte el equipo la tabla no recibe notas", async () => {
    await conJornada();
    expect(await anota(0, [op(id(0), "p1", 4)], en("2027-02-25T08:19"))).toMatchObject({ ok: false });
    expect(await anota(0, [op(id(0), "p1", 4)], en("2027-02-25T08:20"))).toMatchObject({ ok: true });
  });
});

describe("La ficha", () => {
  it("muestra cada turno, el último primero, con su puntaje y su asistencia", async () => {
    await conJornada(8);
    expect(await entrevistasDe(id(99), "col", FASE, DURANTE)).toEqual([]);
    await calificar([id(1)], 5);
    await anota(3, [op(id(0), "pre", "no", "", "sop"), op(id(1), "pre", "si", "", "sop")]);
    expect(await entrevistasDe(id(1), "uy", FASE, DESPUES)).toMatchObject([{ codigo: "G1BOG", turno: "G1-P1S1", estado: "ok", asistio: "Asistió", fila: { puntaje: 100 }, cuando: expect.stringContaining("Uruguay") }]);
    await hacer({ accion: "crear", pais: "col", dia: "2027-02-27", horario: "m", ciudades: ["col|bogota"], publico: "bac", paneles: 1 }, DURANTE);
    await hacer({ accion: "mover", id: id(0), de: 1, n: 2, p: 0, s: 1 }, DURANTE);
    expect((await entrevistasDe(id(0), "col", FASE, DURANTE)).map((e) => [e.n, e.estado])).toEqual([[2, "pen"], [1, "no"]]);
  });
});

it("los enlaces a la ficha abren la pestaña «Entrevista»", () => {
  const u = new URL(rutaFicha(id(1)), "http://localhost");
  expect(leerFicha(Object.fromEntries(u.searchParams)).ver).toBe("entrevista");
});

describe("El Excel", () => {
  it("trae las hojas de siempre, con fórmulas y sin datos de contacto fuera de General y Soporte", async () => {
    await conJornada();
    mundo.gente[0]!.nombres = "=HYPERLINK(\"http://malo\")";
    await calificar([id(0), id(1)], 5);
    const c = await contexto(fuente, DESPUES), libro = new ExcelJS.Workbook();
    await libro.xlsx.load((await excelDePanel(c, c.agenda.jornadas![0]!, 0)) as never);
    expect(libro.worksheets.map((h) => h.name)).toEqual(["General", "Capitán", "Jurado 1", "Jurado 2", "Soporte", "Imprimir", "Guía de Preguntas"]);
    const g = libro.getWorksheet("General")!, cap = libro.getWorksheet("Capitán")!;
    expect(g.rowCount).toBe(47);
    expect([g.getCell("K4").formula, g.getCell("N4").formula, g.getCell("O4").formula]).toEqual(["'Capitán'!L4", "SUM(K4:M4)", "N4/45*100"]);
    expect([g.getCell("N4").result, g.getCell("O4").result]).toEqual([45, 100]);
    expect([cap.getCell("L4").formula, cap.getCell("I4").value]).toEqual(["SUM(I4:K4)", 5]);
    expect(String(g.getCell("C4").value)).toMatch(/^'=/);
    for (const nombre of ["Capitán", "Jurado 1", "Jurado 2", "Imprimir"]) { const t = JSON.stringify(libro.getWorksheet(nombre)!.getSheetValues()); expect(t).not.toContain("prueba.test"); expect(t).not.toContain("+57"); }
    expect(JSON.stringify(libro.getWorksheet("Soporte")!.getSheetValues())).toContain("persona0@prueba.test");
  });
});

describe("Permisos en las rutas", () => {
  it("cada rol llega solo hasta donde puede", async () => {
    const db = await getDb(), CLAVE = "Clave-de-prueba-22";
    let ip = 0;
    const entrar = async (rol: Rol) => {
      const correo = `ent.${rol}@tocaunavida.org`, u = await crearUsuario({ correo, nombre: "Persona Prueba", rol, paises: ["col"], clave: CLAVE }, "pruebas");
      if (!u.ok) throw new Error(JSON.stringify(u));
      const s = await iniciarSesion({ usuario: correo, clave: CLAVE }, { ip: `10.9.0.${ip++}` });
      if (!s.ok || !("token" in s)) throw new Error(JSON.stringify(s));
      return { cookie: `${nombreCookie()}=${s.token as string}` };
    };
    const [admin, direccion, lector, jurado] = [await entrar("admin"), await entrar("direccion"), await entrar("lector"), await entrar("jurado")];
    await conJornada(4);
    const uno = await db.collection("auth_usuarios").findOne({ rol: "jurado" }), quien = (uno!._id as ObjectId).toString(), a = await leerAgenda();
    a.jornadas![0]!.paneles[0]!.equipo.cap = [quien];
    await guardarAgenda(a, "Ana", new Date(ANTES));
    const base = "http://localhost:3000", ctx = { params: Promise.resolve({ n: "1" }) };
    const pedir = (q: { cookie: string }, url: string, cuerpo?: object) => new Request(base + url, { method: cuerpo ? "POST" : "GET", headers: { cookie: q.cookie, host: "localhost:3000", origin: base, "content-type": "application/json" }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
    const cambio = { accion: "llenar", revision: 0 }, config = { accion: "configurar", revision: 0, config: configInicial(FASE) }, E = "/api/admin/seleccion/entrevistas";
    // Sin la fase 2 confirmada no hay hojas que hacer: 404 después de pasar el permiso.
    const estado = async (r: Promise<Response>) => (await r).status;
    for (const [q, agenda, conf, excel, pdf, tabla] of [[admin, 409, 409, 200, 404, 403], [direccion, 409, 409, 403, 404, 403], [lector, 403, 403, 403, 403, 403], [jurado, 403, 403, 403, 403, 200]] as const) {
      expect(await estado(agendaApi(pedir(q, E, cambio)))).toBe(agenda);
      expect(await estado(agendaApi(pedir(q, E, config)))).toBe(conf);
      expect(await estado(excelApi(pedir(q, `${E}/exportar?n=1&panel=0`)))).toBe(excel);
      expect(await estado(pdfApi(pedir(q, `${E}/pdf?n=1&que=pan&panel=0`)))).toBe(pdf);
      expect(await estado(tablaApi(pedir(q, "/api/jurado/1"), ctx))).toBe(tabla);
      expect(await estado(hojaApi(pedir(q, "/api/jurado/1/pdf"), ctx))).toBe(tabla);
    }
    expect(await estado(juradoApi(pedir(admin, "/api/jurado/1", { accion: "terminar" }), ctx))).toBe(403);
    expect(await estado(tablaApi(pedir(jurado, "/api/jurado/2"), { params: Promise.resolve({ n: "2" }) }))).toBe(404);
    expect(await estado(tablaApi(new Request(`${base}/api/jurado/1`), ctx))).toBe(401);
    const ajeno = new Request(`${base}/api/jurado/1`, { method: "POST", headers: { cookie: jurado.cookie, host: "localhost:3000", origin: "https://otro.ejemplo", "content-type": "application/json" }, body: "{}" });
    expect(await estado(juradoApi(ajeno, ctx))).toBe(403);
  });
});
