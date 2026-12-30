// Comentarios del equipo sobre una persona. Los ve todo el equipo con acceso a su país; no se editan ni se borran, y no salen
// en ninguna exportación.
import "server-only";
import type { Db, ObjectId } from "mongodb";
import { z } from "zod";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import { MAX_COMENTARIO } from "./config";

export const COL_COMENTARIOS = "ficha_comentarios";
type Doc = { _id?: ObjectId; convocatoria: string; inscripcion: string; texto: string; por: string; usuarioId: string; en: Date };
export type Comentario = { id: string; texto: string; por: string; en: number };

export const CuerpoComentario = z.object({ texto: z.string().trim().min(1).max(MAX_COMENTARIO) }).strict();

const db = conIndices("ficha_comentarios", (d: Db) => d.collection<Doc>(COL_COMENTARIOS).createIndex({ convocatoria: 1, inscripcion: 1, en: -1 }));
const coleccion = async () => (await db()).collection<Doc>(COL_COMENTARIOS);

export async function agregarComentario(inscripcion: string, texto: string, actor: { id: string; nombre: string }, en = new Date()): Promise<void> {
  await (await coleccion()).insertOne({ convocatoria: entorno().CONVOCATORIA_ID, inscripcion, texto, por: actor.nombre, usuarioId: actor.id, en });
}
/** El más reciente primero. */
export const leerComentarios = async (inscripcion: string): Promise<Comentario[]> => (await comentariosDe([inscripcion])).get(inscripcion) ?? [];
export async function comentariosDe(inscripciones: string[]): Promise<Map<string, Comentario[]>> {
  const m = new Map<string, Comentario[]>();
  if (!inscripciones.length) return m;
  for (const d of await (await coleccion()).find({ convocatoria: entorno().CONVOCATORIA_ID, inscripcion: { $in: inscripciones } }, { batchSize: 5000 }).sort({ en: -1, _id: -1 }).toArray()) {
    const c = { id: d._id.toHexString(), texto: d.texto, por: d.por, en: d.en.getTime() }, l = m.get(d.inscripcion);
    if (l) l.push(c); else m.set(d.inscripcion, [c]);
  }
  return m;
}
