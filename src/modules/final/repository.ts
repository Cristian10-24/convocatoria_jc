// Lo que guarda la selección final. La fórmula, los cupos y las decisiones van en un solo documento (`fin_estado`) que cambia solo si nadie
// lo cambió antes. Al confirmar una ciudad, su resultado queda aparte (`fin_resultados`), persona por persona, y ya no se recalcula.
import "server-only";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import type { DecisionMeta, Desempate, Fila, Mano, Marca } from "./calculo";
import type { Cupos, Formula } from "./config";

export const COL_FINAL = "fin_estado";
export const COL_RESULTADO = "fin_resultados";

/** `resultado`: el grupo de filas de esa confirmación. */
export type Confirmada = Omit<Marca, "motivo"> & { formula: Formula; propia: boolean; cupos: Cupos; resultado: ObjectId; libres: number; sel: number; esp: number };
export type Final = {
  revision: number;
  /** null: todavía es la inicial. */
  general: Formula | null;
  /** Todo por ciudad: «col|bogota». */
  propias: Record<string, Formula>; cupos: Record<string, Cupos>; empates: Record<string, Desempate[]>; metas: Record<string, DecisionMeta>; confirmadas: Record<string, Confirmada>;
  /** Por inscripción. */
  manos: Record<string, Mano>;
  /** Quién cambió qué. Lo último, al final. */
  historial: (Omit<Marca, "motivo"> & { que: string; motivo?: string })[];
};
export type Grupo = "sel" | "esp" | "bajo";
export type FilaGuardada = Fila & { grupo: Grupo; puesto: number };

const db = conIndices("seleccion_final", (d: Db) => Promise.all([
  d.collection(COL_FINAL).createIndex({ convocatoria: 1 }, { unique: true, name: "una_por_convocatoria" }),
  d.collection(COL_RESULTADO).createIndex({ resultado: 1, id: 1 }, { unique: true, name: "uno_por_confirmacion" }),
  d.collection(COL_RESULTADO).createIndex({ id: 1 }, { name: "por_persona" }),
]));
const estados = async () => (await db()).collection<Final & { convocatoria: string }>(COL_FINAL);
const resultados = async () => (await db()).collection<FilaGuardada & { resultado: ObjectId; lugar: string }>(COL_RESULTADO);
const esta = () => ({ convocatoria: entorno().CONVOCATORIA_ID });

export const FINAL_VACIO: Final = { revision: 0, general: null, propias: {}, cupos: {}, empates: {}, metas: {}, confirmadas: {}, manos: {}, historial: [] };
export async function leerFinal(): Promise<Final> {
  return ((await (await estados()).findOne(esta(), { projection: { _id: 0, convocatoria: 0 } })) as Final | null) ?? FINAL_VACIO;
}
/** false: alguien la cambió después de leerla. */
export async function guardarFinal(f: Final): Promise<boolean> {
  const doc = { ...esta(), ...f, revision: f.revision + 1 };
  try {
    if (!f.revision) { await (await estados()).insertOne(doc); return true; }
    return (await (await estados()).replaceOne({ ...esta(), revision: f.revision }, doc)).matchedCount === 1;
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return false;
    throw e;
  }
}

export async function guardarResultado(resultado: ObjectId, lugar: string, filas: FilaGuardada[]): Promise<void> {
  if (filas.length) await (await resultados()).insertMany(filas.map((f) => ({ resultado, lugar, ...f })), { ordered: false });
}
export async function borrarResultado(ids: ObjectId[]): Promise<void> {
  if (ids.length) await (await resultados()).deleteMany({ resultado: { $in: ids } });
}
/** Los grupos en los que quedó una persona, con el identificador de cada confirmación. */
export async function gruposDe(id: string): Promise<{ resultado: ObjectId; grupo: Grupo }[]> {
  return (await (await resultados()).find({ id }, { projection: { _id: 0, resultado: 1, grupo: 1 } }).toArray()).map((f) => ({ resultado: f.resultado, grupo: f.grupo }));
}
export async function leerResultados(ids: ObjectId[]): Promise<Map<string, FilaGuardada[]>> {
  const m = new Map<string, FilaGuardada[]>();
  if (!ids.length) return m;
  for (const { resultado, ...f } of await (await resultados()).find({ resultado: { $in: ids } }, { projection: { _id: 0, lugar: 0 }, batchSize: 5000 }).sort({ puesto: 1 }).toArray()) {
    const k = resultado.toHexString();
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(f as unknown as FilaGuardada);
  }
  return m;
}
