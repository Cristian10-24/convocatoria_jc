// Lo que guardan los contratos: las plantillas y la última lectura (`con_config`), lo que pasó con los cupos de cada ciudad
// (`con_ciudades`, un documento por ciudad que cambia solo si nadie lo cambió antes) y lo leído de cada documento de ZapSign
// (`con_documentos`). Los enlaces para firmar no se guardan.
import "server-only";
import { MongoServerError, type Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import { SIN_MOVIMIENTOS, type Movimientos } from "./calculo";
import type { Plantilla } from "./config";
import type { EnLista, Lectura } from "./firma";

export const COL_CONFIG = "con_config", COL_CIUDADES = "con_ciudades", COL_DOCUMENTOS = "con_documentos";

export type Config = {
  revision: number; plantillas: Plantilla[];
  /** Desde cuándo son los estados: empezó a leerse entonces y ya terminó. */
  leidoEn?: Date;
  /** La última vez que se leyó la lista completa. */
  listaEn?: Date;
  /** Desde cuándo no responde ZapSign. Se borra cuando vuelve. */
  fallo?: Date;
};
/** `confirmacion`: el resultado de la selección final al que pertenecen los movimientos. */
export type Ciudad = Movimientos & { lugar: string; confirmacion: string; revision: number };
export type Documento = EnLista & {
  leidoEn?: Date; lectura?: Lectura;
  /** ZapSign respondió algo que no se entiende. */
  ilegible?: boolean;
  /** Se unió a mano a una persona. */
  unido?: { id: string; por: string; en: Date };
};

const db = conIndices("contratos", (d: Db) => Promise.all([
  d.collection(COL_CONFIG).createIndex({ convocatoria: 1 }, { unique: true, name: "una_por_convocatoria" }),
  d.collection(COL_CIUDADES).createIndex({ convocatoria: 1, lugar: 1 }, { unique: true, name: "una_por_ciudad" }),
  d.collection(COL_DOCUMENTOS).createIndex({ convocatoria: 1, token: 1 }, { unique: true, name: "uno_por_documento" }),
]));
const esta = () => ({ convocatoria: entorno().CONVOCATORIA_ID });
type Con<T> = T & { convocatoria: string };
const configs = async () => (await db()).collection<Con<Config>>(COL_CONFIG);
const ciudades = async () => (await db()).collection<Con<Ciudad>>(COL_CIUDADES);
const documentos = async () => (await db()).collection<Con<Documento>>(COL_DOCUMENTOS);
const esRepetido = (e: unknown): boolean => e instanceof MongoServerError && e.code === 11000;
const SOLO = { projection: { _id: 0, convocatoria: 0 } } as const;

// ---------- Plantillas y última lectura ----------

export async function leerConfig(): Promise<Config> {
  const d = await (await configs()).findOne(esta(), SOLO);
  return { ...d, revision: d?.revision ?? 0, plantillas: d?.plantillas ?? [] };
}
async function crearConfig(): Promise<void> {
  await (await configs()).updateOne(esta(), { $setOnInsert: { revision: 0, plantillas: [] } }, { upsert: true }).catch((e: unknown) => { if (!esRepetido(e)) throw e; });
}
/** false: alguien las cambió después de leerlas. */
export async function guardarPlantillas(revision: number, plantillas: Plantilla[]): Promise<boolean> {
  if (!revision) await crearConfig();
  return (await (await configs()).updateOne({ ...esta(), revision }, { $set: { plantillas }, $inc: { revision: 1 } })).matchedCount === 1;
}
/** No cambia la revisión. Una lectura vieja no pisa a una más nueva. */
export async function anotarLectura(x: { listaEn: Date } | { leidoEn: Date }): Promise<void> {
  await crearConfig();
  await (await configs()).updateOne(esta(), { $max: x, $unset: { fallo: "" } });
}
export async function anotarFallo(en: Date): Promise<void> {
  await crearConfig();
  await (await configs()).updateOne({ ...esta(), fallo: { $exists: false } }, { $set: { fallo: en } });
}

// ---------- Ciudades ----------

export async function leerCiudades(): Promise<Map<string, Ciudad>> {
  return new Map((await (await ciudades()).find(esta(), SOLO).toArray()).map((c) => [c.lugar, c as unknown as Ciudad]));
}
export const ciudadVacia = (lugar: string, confirmacion: string): Ciudad => ({ ...SIN_MOVIMIENTOS, lugar, confirmacion, revision: 0 });
/** false: alguien la cambió después de leerla. */
export async function guardarCiudad(c: Ciudad): Promise<boolean> {
  const doc = { ...esta(), ...c, revision: c.revision + 1 };
  try {
    if (!c.revision) { await (await ciudades()).insertOne(doc); return true; }
    return (await (await ciudades()).replaceOne({ ...esta(), lugar: c.lugar, revision: c.revision }, doc)).matchedCount === 1;
  } catch (e) {
    if (esRepetido(e)) return false;
    throw e;
  }
}

// ---------- Documentos ----------

export async function leerDocumentos(): Promise<Documento[]> {
  return (await (await documentos()).find({ ...esta(), borrado: false }, { ...SOLO, batchSize: 5000 }).toArray()) as unknown as Documento[];
}
export async function guardarLista(l: EnLista[]): Promise<void> {
  if (l.length) await (await documentos()).bulkWrite(l.map(({ token, ...x }) => ({ updateOne: { filter: { ...esta(), token }, update: { $set: x }, upsert: true } })), { ordered: false });
}
export async function guardarLectura(token: string, leidoEn: Date, x: { lectura: Lectura } | "ausente" | "ilegible"): Promise<void> {
  // Una lectura que empezó antes no pisa a otra más nueva.
  await (await documentos()).updateOne({ ...esta(), token, $or: [{ leidoEn: { $exists: false } }, { leidoEn: { $lte: leidoEn } }] },
    x === "ausente" ? { $set: { borrado: true, leidoEn } } : x === "ilegible" ? { $set: { ilegible: true, leidoEn } } : { $set: { lectura: x.lectura, leidoEn }, $unset: { ilegible: "" } });
}
/** false: otra persona ya lo unió, o ya no está. */
export async function unirDocumento(token: string, unido: NonNullable<Documento["unido"]>): Promise<boolean> {
  return (await (await documentos()).updateOne({ ...esta(), token, borrado: false, unido: { $exists: false } }, { $set: { unido } })).matchedCount === 1;
}
