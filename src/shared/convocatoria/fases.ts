// Fases guardadas desde el panel (colección `conv_fases`, un documento por convocatoria). Vive en shared/ porque la selección
// lee sus fechas; solo el módulo `fases` escribe. Sin documento valen FASES_INICIALES.
// `version` evita que dos personas se pisen y el historial se guarda en la misma operación que el cambio.
import "server-only";
import { MongoServerError } from "mongodb";
import { z } from "zod";
import { entorno } from "@/shared/config/env";
import { Fase, FASE_1, FASE_2, FASES_INICIALES } from "@/shared/config/fases";
import { getDb } from "@/shared/db/mongo";

export const COL_FASES = "conv_fases";
export type CambioFases = { en: Date; por: string; usuarioId: string; cambio: string; antes: Fase[] };
export type DocFases = { _id: string; version: number; fases: Fase[]; historial: CambioFases[] };

const coleccion = async () => (await getDb()).collection<DocFases>(COL_FASES);

export async function leerFases(): Promise<{ version: number; fases: Fase[] }> {
  const _id = entorno().CONVOCATORIA_ID;
  const d = await (await coleccion()).findOne({ _id }, { projection: { version: 1, fases: 1 } });
  if (!d) return { version: 0, fases: [...FASES_INICIALES] };
  // Un documento dañado se dice, no se tapa: con otras fechas, la selección decidiría mal.
  return { version: d.version, fases: z.array(Fase).parse(d.fases) };
}

/** Guarda si nadie cambió las fases desde `version` (0 = nunca se habían guardado). false = conflicto. */
export async function guardarFases(version: number, fases: Fase[], cambio: CambioFases): Promise<boolean> {
  const col = await coleccion(), _id = entorno().CONVOCATORIA_ID;
  if (version === 0) {
    try {
      await col.insertOne({ _id, version: 1, fases, historial: [cambio] });
      return true;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return false;
      throw e;
    }
  }
  return (await col.updateOne({ _id, version }, { $set: { fases }, $inc: { version: 1 }, $push: { historial: cambio } })).matchedCount === 1;
}

/** Fechas de una fase con pantalla propia. Siempre las tiene: «Fases» no deja quitarlas. */
export async function fechasDe(id: typeof FASE_1 | typeof FASE_2): Promise<{ inicio: string; fin: string }> {
  const f = (await leerFases()).fases.find((x) => x.id === id);
  if (!f?.inicio || !f.fin) throw new Error(`La fase ${id} no tiene fechas.`);
  return { inicio: f.inicio, fin: f.fin };
}
