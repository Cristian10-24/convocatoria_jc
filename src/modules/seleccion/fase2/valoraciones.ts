// Si lo que respondió cada persona cumple o no. Puede venir de un archivo o de una revisión a mano, que es la que manda,
// salvo que un archivo posterior se haya subido con la opción de cambiar lo revisado a mano.
import "server-only";
import type { Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import { filasAplicadas, leerCargas, type Importacion } from "../cargas";
import type { Actor } from "../tipos";

export const COL_VALORACIONES_MANO = "sel_valoraciones_mano";
type Revision = { cumple: boolean; motivo: string; por: string; usuarioId: string; en: Date };
type AMano = Revision & { convocatoria: string; inscripcion: string; historial: Revision[] };
export type FilaValoracion = { inscripcion: string; cumple: boolean; motivo: string; /** Se eligió que reemplazara lo revisado a mano. */ sobreMano?: boolean };
export type Valoracion = { cumple: boolean; motivo: string; via: "mano" | "archivo"; por: string; en: number };

const db = conIndices("seleccion_valoraciones_mano", (d: Db) => d.collection<AMano>(COL_VALORACIONES_MANO).createIndex({ convocatoria: 1, inscripcion: 1 }, { unique: true, name: "una_por_persona" }));
const aMano = async () => (await db()).collection<AMano>(COL_VALORACIONES_MANO);

export async function valoraciones(inscripcion?: string, cargas?: Importacion[]): Promise<Map<string, Valoracion>> {
  const una = inscripcion ? { inscripcion } : {};
  const [filas, manos] = await Promise.all([
    leerCargas("valoraciones").then((l) => filasAplicadas<FilaValoracion>("valoraciones", cargas ?? l, ["cumple", "motivo", "sobreMano"], inscripcion)),
    (await aMano()).find({ convocatoria: entorno().CONVOCATORIA_ID, ...una }, { projection: { _id: 0, inscripcion: 1, cumple: 1, motivo: 1, por: 1, en: 1 }, batchSize: 5000 }).toArray(),
  ]);
  const m = new Map<string, Valoracion>(), cambiadas = new Map<string, number>();
  for (const f of filas) {
    m.set(f.inscripcion, { cumple: f.cumple, motivo: f.motivo, via: "archivo", por: f.carga.por, en: f.carga.creadoEn.getTime() });
    if (f.sobreMano) cambiadas.set(f.inscripcion, f.carga.creadoEn.getTime());
  }
  for (const r of manos) if ((cambiadas.get(r.inscripcion) ?? 0) <= r.en.getTime()) m.set(r.inscripcion, { cumple: r.cumple, motivo: r.motivo, via: "mano", por: r.por, en: r.en.getTime() });
  return m;
}

/** Guarda la revisión a mano. Devuelve cómo deshacerla, por si la fase se confirmó en ese mismo momento. */
export async function guardarRevision(inscripcion: string, r: { cumple: boolean; motivo: string }, actor: Actor, en: Date): Promise<() => Promise<void>> {
  const col = await aMano(), clave = { convocatoria: entorno().CONVOCATORIA_ID, inscripcion };
  const revision: Revision = { ...r, por: actor.nombre, usuarioId: actor.id, en };
  const antes = await col.findOneAndUpdate(clave, { $set: revision, $push: { historial: revision } }, { upsert: true, returnDocument: "before" });
  return async () => {
    if (!antes) await col.deleteOne({ ...clave, en });
    else await col.replaceOne({ ...clave, en }, { convocatoria: antes.convocatoria, inscripcion, cumple: antes.cumple, motivo: antes.motivo, por: antes.por, usuarioId: antes.usuarioId, en: antes.en, historial: antes.historial });
  };
}
