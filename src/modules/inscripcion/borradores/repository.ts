// Borradores de inscripción (colección insc_borradores): datos de contacto de quien empezó y no terminó, para poder
// retomar y para recordatorios. Uno por convocatoria, país y correo. Se borran solos 60 días después del cierre (TTL).
import "server-only";
import { ObjectId, type Db, type Filter } from "mongodb";
import type { PaisSlug } from "@/shared/config/paises";
import { conIndices } from "@/shared/db/mongo";

export const COL_BORRADORES = "insc_borradores";

export type EnvioRecordatorio = { enviadoEn: Date; estado: "enviado" | "fallido"; messageId?: string; error?: string; por: string };

export type Borrador = {
  _id: ObjectId;
  convocatoria: string;
  pais: PaisSlug;
  correo: string;
  nombres?: string;
  apellidos?: string;
  /** WhatsApp en formato internacional (+598…). */
  whatsapp?: string;
  sede?: string;
  utm?: { source?: string; medium?: string; campaign?: string; content?: string; term?: string; id?: string };
  ultimoPaso: string;
  /** Identificador del avance guardado en el dispositivo de la persona (no contiene datos). */
  idLocal?: string;
  ultimaActividad: Date;
  creadoEn: Date;
  estado: "incompleto" | "completado";
  completadoEn?: Date;
  /** Recordatorios enviados con éxito (máximo 2) y el registro de cada intento. */
  recordatoriosEnviados: number;
  recordatorios?: EnvioRecordatorio[];
  primerRecordatorioEn?: Date;
  /** La persona pidió no recibir más recordatorios: se respeta siempre. */
  noRecordar?: boolean;
  /** Mientras se envía un recordatorio (evita dos envíos a la vez). */
  enviandoHasta?: Date;
  /** Fecha de borrado automático (TTL). */
  expiraEn: Date;
};

const db = conIndices("inscripcion-borradores", (d: Db) => {
  const c = d.collection<Borrador>(COL_BORRADORES);
  return Promise.all([
    c.createIndex({ convocatoria: 1, pais: 1, correo: 1 }, { unique: true, name: "uno_por_correo" }),
    c.createIndex({ convocatoria: 1, pais: 1, estado: 1, ultimaActividad: -1 }),
    c.createIndex({ expiraEn: 1 }, { expireAfterSeconds: 0, name: "borrado_automatico" }),
  ]);
});

export async function coleccionBorradores() {
  return (await db()).collection<Borrador>(COL_BORRADORES);
}

export async function guardar(
  clave: { convocatoria: string; pais: PaisSlug; correo: string },
  datos: Partial<Pick<Borrador, "nombres" | "apellidos" | "whatsapp" | "sede" | "utm" | "idLocal">> & { ultimoPaso: string },
  ctx: { ahora: Date; expiraEn: Date },
): Promise<void> {
  const set: Record<string, unknown> = { ultimoPaso: datos.ultimoPaso, ultimaActividad: ctx.ahora, expiraEn: ctx.expiraEn };
  for (const k of ["nombres", "apellidos", "whatsapp", "sede", "idLocal"] as const) if (datos[k]) set[k] = datos[k];
  const alta: Record<string, unknown> = { creadoEn: ctx.ahora, estado: "incompleto", recordatoriosEnviados: 0 };
  if (datos.utm && Object.keys(datos.utm).length) alta.utm = datos.utm;
  const c = await coleccionBorradores();
  // Un borrador ya completado no vuelve a «incompleto» (p. ej. si la persona abre otra vez el formulario).
  try {
    await c.updateOne({ ...clave, estado: { $ne: "completado" } } as Filter<Borrador>, { $set: set, $setOnInsert: alta }, { upsert: true });
  } catch (e) {
    // Ya existe y está completado (el upsert choca con el índice único): no se toca.
    if ((e as { code?: number }).code !== 11000) throw e;
  }
}

/** Marca como completado el borrador de quien terminó la inscripción. */
export async function marcarCompletado(clave: { convocatoria: string; pais: PaisSlug; correo: string }, ahora = new Date()): Promise<void> {
  await (await coleccionBorradores()).updateOne({ ...clave, estado: "incompleto" }, { $set: { estado: "completado", completadoEn: ahora }, $unset: { enviandoHasta: "" } });
}

/** Cuándo empezó el borrador de ese correo (null si no hay). Para la prórroga del cierre. */
export async function creadoEnDeCorreo(clave: { convocatoria: string; pais: PaisSlug; correo: string }): Promise<Date | null> {
  return (await (await coleccionBorradores()).findOne(clave, { projection: { creadoEn: 1 } }))?.creadoEn ?? null;
}

export async function porId(id: string): Promise<Borrador | null> {
  if (!ObjectId.isValid(id) || id.length !== 24) return null;
  return (await coleccionBorradores()).findOne({ _id: new ObjectId(id) });
}

/** Toma el borrador para enviarle un recordatorio, solo si corresponde. null = no corresponde o ya lo tiene otro. */
export async function tomarParaRecordatorio(id: ObjectId, filtroAlcance: Filter<Borrador>, max: number, ahora: Date): Promise<Borrador | null> {
  return (await coleccionBorradores()).findOneAndUpdate(
    {
      ...filtroAlcance,
      _id: id,
      estado: "incompleto",
      noRecordar: { $ne: true },
      recordatoriosEnviados: { $lt: max },
      $or: [{ enviandoHasta: { $exists: false } }, { enviandoHasta: { $lt: ahora } }],
    },
    { $set: { enviandoHasta: new Date(ahora.getTime() + 60_000) } },
    { returnDocument: "after" },
  );
}

export async function registrarRecordatorio(id: ObjectId, envio: EnvioRecordatorio): Promise<void> {
  const ok = envio.estado === "enviado";
  await (await coleccionBorradores()).updateOne(
    { _id: id },
    {
      $push: { recordatorios: envio },
      ...(ok ? { $inc: { recordatoriosEnviados: 1 }, $min: { primerRecordatorioEn: envio.enviadoEn } } : {}),
      $unset: { enviandoHasta: "" },
    },
  );
}

export async function noRecordar(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id) || id.length !== 24) return false;
  const r = await (await coleccionBorradores()).updateOne({ _id: new ObjectId(id) }, { $set: { noRecordar: true } });
  return r.matchedCount > 0;
}
