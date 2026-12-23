// Lo que la fase 2 guarda de cada persona: el envío de sus accesos (`sel_correos_acceso`) y sus tareas (`sel_tareas`).
import "server-only";
import { MongoServerError, type Db, type Filter, type ObjectId } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";

export const COL_CORREOS_ACCESO = "sel_correos_acceso";
export const COL_TAREAS = "sel_tareas";

/** Un documento por persona. Nunca guarda el usuario, la contraseña ni la dirección. */
export type CorreoAcceso = {
  convocatoria: string;
  inscripcion: string;
  /** Importación de la que salió el acceso enviado. Si la persona recibe otro acceso, hay que enviarlo de nuevo. */
  importacion: ObjectId;
  /** «enviando»: lo tiene un proceso hasta `bloqueadoHasta`. */
  estado: "enviando" | "enviado" | "fallido";
  /** Tanda del panel. Impide que la misma tanda le escriba dos veces a una persona. */
  lote: string;
  /** Quién lo envió, o "postulante" si lo pidió desde su página. */
  por: string;
  envios: number;
  creadoEn: Date;
  actualizadoEn: Date;
  bloqueadoHasta?: Date;
  enviadoEn?: Date;
  messageId?: string;
  ultimoError?: string;
};

export type Respuestas = { a: string; b: string };
export type Tareas = {
  convocatoria: string;
  inscripcion: string;
  /** La última vez que abrió la prueba desde su página. No quiere decir que la terminó. */
  abrioEn?: Date;
  respuestas?: Respuestas;
  guardadoEn?: Date;
  enviadasEn?: Date;
  /** Las preguntas tal como estaban al enviarlas. */
  preguntas?: string[];
};

const db = conIndices("seleccion_fase2", (d: Db) => Promise.all([
  d.collection<CorreoAcceso>(COL_CORREOS_ACCESO).createIndex({ convocatoria: 1, inscripcion: 1 }, { unique: true, name: "uno_por_persona" }),
  d.collection<Tareas>(COL_TAREAS).createIndex({ convocatoria: 1, inscripcion: 1 }, { unique: true, name: "una_por_persona" }),
]));
const correos = async () => (await db()).collection<CorreoAcceso>(COL_CORREOS_ACCESO);
const tareas = async () => (await db()).collection<Tareas>(COL_TAREAS);
const clave = (inscripcion: string) => ({ convocatoria: entorno().CONVOCATORIA_ID, inscripcion });
const repetido = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

// ---------- Correos ----------

export async function leerCorreos(): Promise<Map<string, CorreoAcceso>> {
  const docs = await (await correos()).find({ convocatoria: entorno().CONVOCATORIA_ID }).toArray();
  return new Map(docs.map((d) => [d.inscripcion, d]));
}
export async function leerCorreo(inscripcion: string): Promise<CorreoAcceso | null> {
  return (await correos()).findOne(clave(inscripcion));
}

type Toma = { inscripcion: string; importacion: ObjectId; lote: string; por: string; soloSiFalta?: boolean; noDespuesDe?: Date };
/** Reserva el envío. false: otro proceso lo tiene, esta tanda ya le escribió, ya no le falta o es muy pronto para repetirlo. */
export async function tomarCorreo(t: Toma, ahora: Date, plazoMs: number): Promise<boolean> {
  const y: Filter<CorreoAcceso>[] = [{ $or: [{ estado: { $ne: "enviando" } }, { bloqueadoHasta: { $lt: ahora } }] }, { lote: { $ne: t.lote } }];
  if (t.soloSiFalta) y.push({ $or: [{ estado: { $ne: "enviado" } }, { importacion: { $ne: t.importacion } }] });
  if (t.noDespuesDe) y.push({ $or: [{ enviadoEn: { $exists: false } }, { enviadoEn: { $lte: t.noDespuesDe } }] });
  try {
    await (await correos()).updateOne(
      { ...clave(t.inscripcion), $and: y },
      { $set: { importacion: t.importacion, estado: "enviando", lote: t.lote, por: t.por, bloqueadoHasta: new Date(ahora.getTime() + plazoMs), actualizadoEn: ahora }, $setOnInsert: { creadoEn: ahora, envios: 0 } },
      { upsert: true },
    );
    return true;
  } catch (e) {
    // El registro existe pero no cumple las condiciones: el índice único impide crear otro.
    if (repetido(e)) return false;
    throw e;
  }
}
/** Cierra el envío, solo si sigue siendo de esta tanda. */
export async function cerrarCorreo(inscripcion: string, lote: string, r: { ok: true; messageId: string } | { ok: false; error: string }, ahora: Date): Promise<void> {
  await (await correos()).updateOne(
    { ...clave(inscripcion), lote, estado: "enviando" },
    r.ok
      ? { $set: { estado: "enviado", messageId: r.messageId, enviadoEn: ahora, actualizadoEn: ahora }, $inc: { envios: 1 }, $unset: { bloqueadoHasta: "", ultimoError: "" } }
      : { $set: { estado: "fallido", ultimoError: r.error.slice(0, 200), actualizadoEn: ahora }, $unset: { bloqueadoHasta: "" } },
  );
}

// ---------- Tareas ----------

export async function leerTareas(inscripcion: string): Promise<Tareas | null> {
  return (await tareas()).findOne(clave(inscripcion));
}
/** Cuándo envió sus respuestas cada persona que ya las envió. */
export async function leerEnvios(): Promise<Map<string, number>> {
  const docs = await (await tareas()).find({ convocatoria: entorno().CONVOCATORIA_ID, enviadasEn: { $exists: true } }, { projection: { _id: 0, inscripcion: 1, enviadasEn: 1 }, batchSize: 5000 }).toArray();
  return new Map(docs.map((d) => [d.inscripcion, d.enviadasEn!.getTime()]));
}
export async function contarEnvios(): Promise<number> {
  return (await tareas()).countDocuments({ convocatoria: entorno().CONVOCATORIA_ID, enviadasEn: { $exists: true } });
}
/** Las respuestas enviadas de estas personas. */
export async function leerRespuestas(inscripciones: string[]): Promise<Map<string, Pick<Tareas, "respuestas" | "preguntas" | "enviadasEn">>> {
  const docs = await (await tareas())
    .find({ convocatoria: entorno().CONVOCATORIA_ID, inscripcion: { $in: inscripciones }, enviadasEn: { $exists: true } }, { projection: { _id: 0, inscripcion: 1, respuestas: 1, preguntas: 1, enviadasEn: 1 } })
    .toArray();
  return new Map(docs.map((d) => [d.inscripcion, d]));
}
export async function marcarAbierta(inscripcion: string, ahora: Date): Promise<void> {
  await (await tareas()).updateOne(clave(inscripcion), { $set: { abrioEn: ahora } }, { upsert: true });
}
/** Guarda el borrador o el envío definitivo. false: ya las había enviado y no se cambia nada. */
export async function guardarRespuestas(inscripcion: string, respuestas: Respuestas, enviar: { preguntas: string[] } | null, ahora: Date): Promise<boolean> {
  try {
    await (await tareas()).updateOne(
      { ...clave(inscripcion), enviadasEn: { $exists: false } },
      { $set: { respuestas, guardadoEn: ahora, ...(enviar ? { enviadasEn: ahora, preguntas: enviar.preguntas } : {}) } },
      { upsert: true },
    );
    return true;
  } catch (e) {
    if (repetido(e)) return false;
    throw e;
  }
}
