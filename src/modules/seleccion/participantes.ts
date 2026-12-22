// Quién pasó a cada fase. Lo escribe la confirmación de la fase 1; la fase 2 solo lo lee.
import "server-only";
import type { Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";

export const COL_PARTICIPANTES = "sel_participantes";
export type Participante = { convocatoria: string; inscripcion: string; fase: 2 | 3; desde: Date };

const db = conIndices("seleccion_participantes", (d: Db) =>
  d.collection<Participante>(COL_PARTICIPANTES).createIndex({ convocatoria: 1, fase: 1, inscripcion: 1 }, { unique: true, name: "una_vez_por_fase" }));
const coleccion = async () => (await db()).collection<Participante>(COL_PARTICIPANTES);

/** Ids de inscripción de quienes llegaron a la fase. */
export async function enFase(fase: 2 | 3): Promise<string[]> {
  const docs = await (await coleccion()).find({ convocatoria: entorno().CONVOCATORIA_ID, fase }, { projection: { _id: 0, inscripcion: 1 } }).toArray();
  return docs.map((d) => d.inscripcion);
}

export async function estaEnFase(inscripcion: string, fase: 2 | 3): Promise<boolean> {
  return (await (await coleccion()).countDocuments({ convocatoria: entorno().CONVOCATORIA_ID, fase, inscripcion }, { limit: 1 })) > 0;
}

/** Registra a quienes pasan. Repetirlo no duplica a nadie. */
export async function pasarAFase(fase: 2 | 3, inscripciones: string[], ahora = new Date()): Promise<void> {
  if (!inscripciones.length) return;
  const convocatoria = entorno().CONVOCATORIA_ID;
  await (await coleccion()).bulkWrite(
    inscripciones.map((inscripcion) => ({ updateOne: { filter: { convocatoria, fase, inscripcion }, update: { $setOnInsert: { desde: ahora } }, upsert: true } })),
    { ordered: false },
  );
}
