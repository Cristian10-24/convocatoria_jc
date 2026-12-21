// Registro de cada copia (resp_ejecuciones) y bloqueo para que no corran dos a la vez (resp_bloqueo).
import "server-only";
import type { Db } from "mongodb";
import { conIndices } from "@/shared/db/mongo";
import { DIAS_REGISTRO } from "./config";
import type { Conteos } from "./volcado";

export const COL_EJECUCIONES = "resp_ejecuciones";
export const COL_BLOQUEO = "resp_bloqueo";

export type Ejecucion = { en: Date; ok: boolean; duracionMs: number; nombre?: string; diaria?: string; bytes?: number; conteos?: Conteos; error?: string };
type Bloqueo = { _id: "copia"; hasta: Date };

const db = conIndices("respaldo", (d: Db) => {
  const c = d.collection<Ejecucion>(COL_EJECUCIONES);
  return Promise.all([c.createIndex({ ok: 1, en: -1 }), c.createIndex({ en: 1 }, { expireAfterSeconds: DIAS_REGISTRO * 86_400, name: "borrado_automatico" })]);
});

export const baseCompleta = () => db();

export async function registrar(e: Ejecucion): Promise<void> {
  await (await db()).collection<Ejecucion>(COL_EJECUCIONES).insertOne(e);
}

export async function ultimaBuena(): Promise<Ejecucion | null> {
  return (await db()).collection<Ejecucion>(COL_EJECUCIONES).findOne({ ok: true }, { sort: { en: -1 } });
}

export async function hayDiaria(diaria: string): Promise<boolean> {
  return !!(await (await db()).collection<Ejecucion>(COL_EJECUCIONES).findOne({ ok: true, diaria }, { projection: { _id: 1 } }));
}

/** false = ya hay una copia en curso. */
export async function tomarBloqueo(ahora: Date, duracionMs: number): Promise<boolean> {
  try {
    await (await db()).collection<Bloqueo>(COL_BLOQUEO).updateOne({ _id: "copia", hasta: { $lte: ahora } }, { $set: { hasta: new Date(ahora.getTime() + duracionMs) } }, { upsert: true });
    return true;
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return false;
    throw e;
  }
}

export async function soltarBloqueo(): Promise<void> {
  await (await db()).collection<Bloqueo>(COL_BLOQUEO).deleteOne({ _id: "copia" });
}
