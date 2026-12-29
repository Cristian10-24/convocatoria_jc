// Lo que guardan las entrevistas. La configuración y las jornadas van en un solo documento (`ent_agenda`): cada cambio lo
// reemplaza completo y solo si nadie lo cambió antes. Las notas van aparte (`ent_notas`), un documento por persona y puesto: cada
// casilla se guarda sola, en la misma operación queda el registro de quién la cambió, y nada de eso se borra.
import "server-only";
import { MongoServerError, type Db, type Filter } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import type { Agenda, Puesto } from "./config";
import { VACIOS, type Campo, type Valores } from "./notas";

export const COL_AGENDA = "ent_agenda";
export const COL_NOTAS = "ent_notas";
export const COL_PUESTOS = "ent_puestos";

type Dato = string | number;
export type Cambio = {
  /** Lo pone el equipo del jurado: si llega dos veces, se guarda una. */
  id: string; campo: Campo; de: Dato; a: Dato; por: string; nombre: string; en: Date;
  /** No se aplicó: la casilla tenía otro valor, o quien la envió ya no estaba en ese puesto, o la jornada estaba cerrada. */
  pendiente?: "distinta" | "ajena" | "cerrada";
  resuelto?: { por: string; en: Date; usada: boolean };
};
export type Nota = Valores & { convocatoria: string; jornada: number; panel: number; persona: string; puesto: Puesto; cambios: Cambio[] };
export type LugarNota = { jornada: number; panel: number; persona: string; puesto: Puesto };
/** Señales de cada puesto: quién se conectó, si terminó y qué versión de su hoja imprimió. */
export type Senal = {
  convocatoria: string; jornada: number; panel: number; puesto: Puesto;
  visto?: { por: string; en: Date }; fin?: { por: string; en: Date }; impresa?: { v: number; en: Date };
};

const db = conIndices("entrevistas", (d: Db) => Promise.all([
  d.collection(COL_AGENDA).createIndex({ convocatoria: 1 }, { unique: true, name: "una_por_convocatoria" }),
  d.collection<Nota>(COL_NOTAS).createIndex({ convocatoria: 1, jornada: 1, panel: 1, persona: 1, puesto: 1 }, { unique: true, name: "una_por_puesto" }),
  d.collection<Senal>(COL_PUESTOS).createIndex({ convocatoria: 1, jornada: 1, panel: 1, puesto: 1 }, { unique: true, name: "una_por_puesto" }),
]));
const agendas = async () => (await db()).collection<Agenda & { convocatoria: string; cambio: { en: Date; por: string } }>(COL_AGENDA);
const notas = async () => (await db()).collection<Nota>(COL_NOTAS);
const senales = async () => (await db()).collection<Senal>(COL_PUESTOS);
const esta = () => ({ convocatoria: entorno().CONVOCATORIA_ID });
const repetido = (e: unknown): boolean => e instanceof MongoServerError && e.code === 11000;

export const AGENDA_VACIA: Agenda = { revision: 0, config: null, jornadas: null, ultimo: 0, sin: {}, norepro: [], jurados: {} };
export async function leerAgenda(): Promise<Agenda> {
  const d = await (await agendas()).findOne(esta(), { projection: { _id: 0, convocatoria: 0, cambio: 0 } });
  return (d as Agenda | null) ?? AGENDA_VACIA;
}
/** false: alguien la cambió después de leerla. */
export async function guardarAgenda(a: Agenda, por: string, ahora: Date): Promise<boolean> {
  const doc = { ...esta(), ...a, revision: a.revision + 1, cambio: { en: ahora, por } };
  try {
    if (!a.revision) { await (await agendas()).insertOne(doc); return true; }
    return (await (await agendas()).replaceOne({ ...esta(), revision: a.revision }, doc)).matchedCount === 1;
  } catch (e) {
    if (repetido(e)) return false;
    throw e;
  }
}

// ---------- Notas ----------

/** Las notas, sin el historial. `pendientes`: las que alguien debe revisar. */
export type NotaLeida = Omit<Nota, "cambios" | "convocatoria"> & { pendientes: Cambio[] };
export async function leerNotas(f: { jornada?: number; panel?: number; persona?: string } = {}): Promise<NotaLeida[]> {
  return (await notas()).aggregate<NotaLeida>([
    { $match: { ...esta(), ...f } },
    { $project: { _id: 0, jornada: 1, panel: 1, persona: 1, puesto: 1, p1: 1, p2: 1, p3: 1, com: 1, dis: 1, pre: 1, pendientes: { $filter: { input: "$cambios", cond: { $and: [{ $gt: ["$$this.pendiente", null] }, { $not: [{ $gt: ["$$this.resuelto", null] }] }] } } } } },
  ]).toArray();
}
export async function hayNotas(f: { jornada?: number; persona?: string | { $in: string[] } } = {}): Promise<boolean> {
  return Boolean(await (await notas()).findOne({ ...esta(), ...f, $or: [{ p1: { $gt: 0 } }, { p2: { $gt: 0 } }, { p3: { $gt: 0 } }, { "cambios.0": { $exists: true } }] } as Filter<Nota>, { projection: { _id: 1 } }));
}
/** Lo último que cambió esa cuenta en su tabla, lo más reciente primero. */
export async function leerCambiosDe(f: { jornada: number; panel: number; puesto: Puesto }, por: string, cuantos: number): Promise<(Cambio & { persona: string })[]> {
  return (await notas()).aggregate<Cambio & { persona: string }>([
    { $match: { ...esta(), ...f } }, { $unwind: "$cambios" }, { $match: { "cambios.por": por } }, { $sort: { "cambios.en": -1 } }, { $limit: cuantos },
    { $replaceRoot: { newRoot: { $mergeObjects: ["$cambios", { persona: "$persona" }] } } },
  ]).toArray();
}

async function asegurar(l: LugarNota): Promise<void> {
  try { await (await notas()).updateOne({ ...esta(), ...l }, { $setOnInsert: { ...VACIOS, cambios: [] } }, { upsert: true }); } catch (e) { if (!repetido(e)) throw e; }
}
export type Guardada = { queda: "guardada" } | { queda: "pendiente"; valor: Dato };
/**
 * Guarda una casilla solo si todavía dice lo que el jurado estaba viendo (`de`). Si dice otra cosa, no la pisa: deja lo que llegó
 * en el registro, por revisar, y devuelve lo que hay.
 */
export async function guardarCasilla(l: LugarNota, c: Omit<Cambio, "pendiente" | "resuelto">, impide?: "ajena" | "cerrada"): Promise<Guardada> {
  const col = await notas(), donde = { ...esta(), ...l }, nueva = { "cambios.id": { $ne: c.id } } as Filter<Nota>;
  await asegurar(l);
  if (!impide && (await col.updateOne({ ...donde, ...nueva, [c.campo]: c.de } as Filter<Nota>, { $set: { [c.campo]: c.a }, $push: { cambios: c } })).modifiedCount) return { queda: "guardada" };
  const doc = (await col.findOne(donde))!, ya = doc.cambios.find((x) => x.id === c.id);
  if (ya) return ya.pendiente && !ya.resuelto ? { queda: "pendiente", valor: doc[ya.campo] } : { queda: "guardada" };
  // Ya dice lo mismo: no hay nada que revisar.
  if (doc[c.campo] === c.a) return { queda: "guardada" };
  const r = await col.updateOne({ ...donde, ...nueva }, { $push: { cambios: { ...c, pendiente: impide ?? "distinta" } } });
  return r.modifiedCount || impide ? { queda: "pendiente", valor: doc[c.campo] } : guardarCasilla(l, c, impide);
}
/** Decide una nota por revisar. `usar`: poner la que llegó en lugar de la que está. false: ya la había decidido alguien. */
export async function resolverCasilla(l: LugarNota, id: string, usar: boolean, quien: { id: string; nombre: string }, en: Date): Promise<boolean> {
  const col = await notas(), donde = { ...esta(), ...l }, doc = await col.findOne(donde), c = doc?.cambios.find((x) => x.id === id && x.pendiente && !x.resuelto);
  if (!doc || !c) return false;
  const r = await col.updateOne({ ...donde, [c.campo]: doc[c.campo], cambios: { $elemMatch: { id, resuelto: { $exists: false } } } } as Filter<Nota>, {
    $set: { "cambios.$[x].resuelto": { por: quien.nombre, en, usada: usar }, ...(usar ? { [c.campo]: c.a } : {}) },
  }, { arrayFilters: [{ "x.id": id }] });
  if (!r.modifiedCount) return false;
  if (usar) await col.updateOne(donde, { $push: { cambios: { id: `${id}-r`, campo: c.campo, de: doc[c.campo], a: c.a, por: quien.id, nombre: quien.nombre, en } } });
  return true;
}

// ---------- Señales de los puestos ----------

export async function leerSenales(f: { jornada?: number; panel?: number } = {}): Promise<Senal[]> {
  return (await senales()).find({ ...esta(), ...f }, { projection: { _id: 0 } }).toArray();
}
type LugarSenal = { jornada: number; panel: number; puesto: Puesto };
export async function marcarSenal(l: LugarSenal, x: Partial<Pick<Senal, "visto" | "fin" | "impresa">>, quitarFin = false): Promise<void> {
  const cambio = () => ({ ...(Object.keys(x).length ? { $set: x } : {}), ...(quitarFin ? { $unset: { fin: "" as const } } : {}) });
  const col = await senales();
  try { await col.updateOne({ ...esta(), ...l }, cambio(), { upsert: true }); } catch (e) { if (!repetido(e)) throw e; await col.updateOne({ ...esta(), ...l }, cambio()); }
}
