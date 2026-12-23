// Datos de la fase 1. Un documento por convocatoria guarda criterios, resumen de la simulación y confirmación; `revision`
// cambia con cada escritura y solo guarda quien parte de la última, así dos personas no se pisan y nada cambia en medio de
// una confirmación. El resultado por persona va aparte, ligado a su simulación.
import "server-only";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { conIndices } from "@/shared/db/mongo";
import type { Actor } from "../tipos";
import { AJUSTES_VACIOS, type Ajustes, type Pregunta, type Resultado } from "./criterios";

export const COL_FASE1 = "sel_fase1";
export const COL_RESULTADOS = "sel_fase1_resultados";
export const COL_DECISIONES = "sel_fase1_decisiones";

export type Conteo = { total: number; pasan: number };
export type Simulacion = {
  id: ObjectId;
  version: number;
  ajustes: Pick<Ajustes, "criterios" | "minimo">;
  /** Las preguntas de esos criterios como estaban al simular. */
  preguntas: Pregunta[];
  /** Con qué inscripciones se calculó: si cambia, la simulación quedó vieja. */
  huella: string;
  /** Primer día de la fase cuando se calculó (decide la edad). Las primeras simulaciones no lo guardaban: era el 16 feb 2027. */
  inicio?: string;
  por: string;
  en: Date;
  /** «col|bogota» → cuántas personas y cuántas pasan. */
  lugares: Record<string, Conteo>;
  /** Por lugar, cuántas salen por cada criterio (o «corte»). */
  motivos: Record<string, Record<string, number>>;
  repetidas: number;
};
export type Fase1 = Ajustes & {
  _id: string;
  revision: number;
  /** Versión de los criterios: el estimado no la cambia. */
  version: number;
  simulacion?: Simulacion;
  /** La simulación anterior, solo para comparar. */
  anterior?: Simulacion;
  /** `lista: false`: se bloqueó, pero falta terminar de pasar a las personas a la fase 2. */
  confirmada?: { por: string; usuarioId: string; en: Date; pasan: number; total: number; lista: boolean };
  /** Decisiones a mano que cuentan. Una que no está aquí no llegó a guardarse. */
  decisiones?: ObjectId[];
  historial: { version: number; por: string; usuarioId: string; en: Date; criterios: Ajustes["criterios"]; minimo: number }[];
};
export type ResultadoGuardado = Resultado & { simulacion: ObjectId; inscripcion: string; pais: PaisSlug; lugar: string };
/** Cada cambio a mano es un documento nuevo. Vale el último: `pasa: null` vuelve a la decisión del sistema. */
export type Decision = { _id: ObjectId; convocatoria: string; inscripcion: string; pasa: boolean | null; motivo: string; por: string; usuarioId: string; en: Date };

const db = conIndices("seleccion_fase1", (d: Db) => Promise.all([
  d.collection(COL_RESULTADOS).createIndex({ simulacion: 1, inscripcion: 1 }, { unique: true, name: "uno_por_simulacion" }),
  d.collection(COL_DECISIONES).createIndex({ convocatoria: 1, inscripcion: 1, en: 1 }),
]));
const fases = async () => (await db()).collection<Fase1>(COL_FASE1);
const resultados = async () => (await db()).collection<ResultadoGuardado>(COL_RESULTADOS);
const decisiones = async () => (await db()).collection<Decision>(COL_DECISIONES);
const idFase = () => entorno().CONVOCATORIA_ID;

export async function leerFase1(): Promise<Fase1> {
  return (await (await fases()).findOne({ _id: idFase() })) ?? { _id: idFase(), revision: 0, version: 0, historial: [], ...AJUSTES_VACIOS };
}

/**
 * Cambia la fase si nadie lo hizo desde `revision`. Con la fase confirmada no cambia nada más, salvo terminar de
 * confirmarla. false: conflicto.
 */
export async function cambiarFase1(revision: number, cambios: Partial<Pick<Fase1, "criterios" | "minimo" | "estimado" | "version" | "simulacion" | "anterior" | "confirmada">>, agregar: { historial?: Fase1["historial"][number]; decisiones?: ObjectId } = {}): Promise<boolean> {
  const r = await (await fases()).updateOne(
    { _id: idFase(), revision, confirmada: { $exists: false } },
    { $inc: { revision: 1 }, ...(Object.keys(cambios).length ? { $set: cambios } : {}), ...(Object.keys(agregar).length ? { $push: agregar } : {}) },
  );
  return r.matchedCount === 1;
}
export async function crearFase1(ajustes: Ajustes, historial: Fase1["historial"][number]): Promise<boolean> {
  try {
    await (await fases()).insertOne({ _id: idFase(), revision: 1, version: 1, historial: [historial], ...ajustes });
    return true;
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return false;
    throw e;
  }
}
export async function terminarConfirmacion(): Promise<void> {
  await (await fases()).updateOne({ _id: idFase(), confirmada: { $exists: true } }, { $set: { "confirmada.lista": true } });
}

export async function guardarResultados(lista: ResultadoGuardado[]): Promise<void> {
  const col = await resultados();
  for (let i = 0; i < lista.length; i += 5000) await col.insertMany(lista.slice(i, i + 5000), { ordered: false });
}
export async function borrarResultados(simulacion: ObjectId): Promise<void> {
  await (await resultados()).deleteMany({ simulacion });
}
export type ResultadoCorto = Omit<ResultadoGuardado, "detalle" | "simulacion">;
export async function leerResultados(simulacion: ObjectId, paises: readonly PaisSlug[]): Promise<ResultadoCorto[]> {
  return (await resultados()).find({ simulacion, pais: { $in: [...paises] } }, { projection: { _id: 0, simulacion: 0, detalle: 0 }, batchSize: 5000 }).toArray();
}
export async function leerResultado(simulacion: ObjectId, inscripcion: string): Promise<ResultadoGuardado | null> {
  return (await resultados()).findOne({ simulacion, inscripcion });
}

/** Guarda la decisión y la hace valer en un solo cambio de la fase. false: la fase cambió mientras tanto y no se guardó. */
export async function guardarDecision(revision: number, d: Pick<Decision, "inscripcion" | "pasa" | "motivo">, actor: Actor, en: Date): Promise<boolean> {
  const _id = new ObjectId();
  const col = await decisiones();
  await col.insertOne({ _id, convocatoria: idFase(), ...d, por: actor.nombre, usuarioId: actor.id, en });
  if (await cambiarFase1(revision, {}, { decisiones: _id })) return true;
  await col.deleteOne({ _id });
  return false;
}
/** La decisión a mano que vale para cada inscripción: la última. */
export async function decisionesVigentes(f: Pick<Fase1, "decisiones">): Promise<Map<string, Decision>> {
  const ids = f.decisiones ?? [], m = new Map<string, Decision>();
  if (!ids.length) return m;
  const docs = new Map((await (await decisiones()).find({ _id: { $in: ids } }).toArray()).map((d) => [d._id.toHexString(), d]));
  for (const id of ids) {
    const d = docs.get(id.toHexString());
    if (!d) continue;
    if (d.pasa === null) m.delete(d.inscripcion);
    else m.set(d.inscripcion, d);
  }
  return m;
}
