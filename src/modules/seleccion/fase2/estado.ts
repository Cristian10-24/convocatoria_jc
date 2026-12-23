// Regla, simulación y confirmación de la fase 2. Un documento por convocatoria.
// - `revision` cambia con cada escritura de la regla, la simulación o una decisión: solo guarda quien parte de la última.
// - `datos` cambia cuando entra un resultado o una valoración. Se confirma solo si no cambió desde que se leyó: así una
//   valoración que llega mientras alguien confirma, o entra en la cuenta o se rechaza.
import "server-only";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { conIndices } from "@/shared/db/mongo";
import type { Actor } from "../tipos";
import type { Motivo, Regla } from "./regla";

export const COL_FASE2 = "sel_fase2";
export const COL_RESULTADOS2 = "sel_fase2_resultados";

export type Conteo = { total: number; completos: number; pasan: number };
export type Simulacion = {
  id: ObjectId;
  version: number;
  regla: Regla;
  /** Con qué respuestas, resultados y valoraciones se calculó. */
  huella: string;
  por: string;
  en: Date;
  lugares: Record<string, Conteo>;
  /** Por lugar, cuántas personas tienen cada motivo. */
  motivos: Record<string, Partial<Record<Motivo, number>>>;
};
/** Cambio a mano. Vale el último de cada persona: `pasa: null` vuelve a la decisión del sistema. */
export type Decision = { inscripcion: string; pasa: boolean | null; motivo: string; por: string; usuarioId: string; en: Date };
export type Fase2 = {
  _id: string;
  revision: number;
  datos: number;
  /** Versión de la regla: el estimado no la cambia. */
  version: number;
  /** null: todavía no se ha decidido el puntaje mínimo. */
  regla: Regla | null;
  /** Personas esperadas por ciudad. Solo sirve para comparar. */
  estimado: Record<string, number>;
  simulacion?: Simulacion;
  anterior?: Simulacion;
  /** `lista: false`: se bloqueó, pero falta terminar de pasar a las personas a la fase 3. */
  confirmada?: { por: string; usuarioId: string; en: Date; pasan: number; total: number; lista: boolean };
  decisiones: Decision[];
  historial: { version: number; por: string; usuarioId: string; en: Date; regla: Regla }[];
};
export type Resultado2 = { inscripcion: string; pais: PaisSlug; lugar: string; puntos: number | null; completa: boolean; motivos: Motivo[]; pasa: boolean };

const db = conIndices("seleccion_fase2_estado", (d: Db) => d.collection(COL_RESULTADOS2).createIndex({ simulacion: 1, inscripcion: 1 }, { unique: true, name: "uno_por_simulacion" }));
const fases = async () => (await db()).collection<Fase2>(COL_FASE2);
const resultados = async () => (await db()).collection<Resultado2 & { simulacion: ObjectId }>(COL_RESULTADOS2);
const NUEVA = { version: 0, regla: null, estimado: {}, decisiones: [], historial: [] };

export async function leerFase2(): Promise<Fase2> {
  const _id = entorno().CONVOCATORIA_ID;
  return (await (await fases()).findOne({ _id })) ?? { _id, revision: 0, datos: 0, ...NUEVA };
}
export async function estaConfirmada(): Promise<boolean> {
  return (await (await fases()).countDocuments({ _id: entorno().CONVOCATORIA_ID, confirmada: { $exists: true } }, { limit: 1 })) > 0;
}

const repetido = (e: unknown) => e instanceof MongoServerError && e.code === 11000;
type Cambios = Partial<Pick<Fase2, "regla" | "estimado" | "version" | "simulacion" | "anterior" | "confirmada">>;
/** Cambia la fase si nadie lo hizo desde `revision`. Con la fase confirmada no cambia nada. false: conflicto. */
export async function cambiarFase2(revision: number, cambios: Cambios, extra: { historial?: Fase2["historial"][number]; decisiones?: Decision; datos?: number } = {}): Promise<boolean> {
  const { datos, ...agregar } = extra, col = await fases(), _id = entorno().CONVOCATORIA_ID;
  if (revision === 0) await col.updateOne({ _id }, { $setOnInsert: { revision: 0, datos: 0, ...NUEVA } }, { upsert: true }).catch((e: unknown) => { if (!repetido(e)) throw e; });
  const r = await col.updateOne(
    { _id, revision, confirmada: { $exists: false }, ...(datos === undefined ? {} : { datos }) },
    { $inc: { revision: 1 }, ...(Object.keys(cambios).length ? { $set: cambios } : {}), ...(Object.keys(agregar).length ? { $push: agregar } : {}) },
  );
  return r.matchedCount === 1;
}
/** Avisa que cambiaron los resultados o las valoraciones. false: la fase ya está confirmada y el cambio no vale. */
export async function anotarDatos(): Promise<boolean> {
  try {
    await (await fases()).updateOne({ _id: entorno().CONVOCATORIA_ID, confirmada: { $exists: false } }, { $inc: { datos: 1 }, $setOnInsert: { revision: 0, ...NUEVA } }, { upsert: true });
    return true;
  } catch (e) {
    if (repetido(e)) return false;
    throw e;
  }
}
export async function terminarConfirmacion2(): Promise<void> {
  await (await fases()).updateOne({ _id: entorno().CONVOCATORIA_ID, confirmada: { $exists: true } }, { $set: { "confirmada.lista": true } });
}

export function decisionesVigentes2(f: Pick<Fase2, "decisiones">): Map<string, Decision & { pasa: boolean }> {
  const m = new Map<string, Decision & { pasa: boolean }>();
  for (const d of f.decisiones) {
    if (d.pasa === null) m.delete(d.inscripcion);
    else m.set(d.inscripcion, { ...d, pasa: d.pasa });
  }
  return m;
}
export const decision = (d: Pick<Decision, "inscripcion" | "pasa" | "motivo">, actor: Actor, en: Date): Decision => ({ ...d, por: actor.nombre, usuarioId: actor.id, en });

export async function guardarResultados2(simulacion: ObjectId, lista: Resultado2[]): Promise<void> {
  const col = await resultados();
  for (let i = 0; i < lista.length; i += 5000) await col.insertMany(lista.slice(i, i + 5000).map((r) => ({ simulacion, ...r })), { ordered: false });
}
export async function borrarResultados2(simulacion: ObjectId): Promise<void> {
  await (await resultados()).deleteMany({ simulacion });
}
export async function leerResultados2(simulacion: ObjectId, paises: readonly PaisSlug[]): Promise<Resultado2[]> {
  return (await resultados()).find({ simulacion, pais: { $in: [...paises] } }, { projection: { _id: 0, simulacion: 0 }, batchSize: 5000 }).toArray();
}
