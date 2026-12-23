// Registro de los correos de confirmación (colección propia `insc_correos`). Un documento por inscripción y tipo:
// el índice único { inscripcionId, tipo } hace que reintentar no cree un segundo registro ni un segundo correo.
import "server-only";
import { MongoServerError, type Db, type Filter, type ObjectId } from "mongodb";
import type { PaisSlug } from "@/shared/config/paises";
import { conIndices } from "@/shared/db/mongo";

export const COL_CORREOS = "insc_correos";

export const TIPOS_CORREO = ["confirmacion", "confirmacion_adulto"] as const;
export type TipoCorreo = (typeof TIPOS_CORREO)[number];

/** "enviando" es interno: el registro está tomado por un proceso hasta `bloqueadoHasta`. */
export type EstadoCorreo = "pendiente" | "enviando" | "enviado" | "fallido";

export type RegistroCorreo = {
  _id?: ObjectId;
  inscripcionId: ObjectId;
  radicado: string;
  convocatoria: string;
  pais: PaisSlug;
  tipo: TipoCorreo;
  destinatario: string;
  estado: EstadoCorreo;
  intentos: number;
  /** Resumen del último error de SES (sin datos personales). */
  ultimoError?: string;
  messageId?: string;
  creadoEn: Date;
  actualizadoEn: Date;
  enviadoEn?: Date;
  bloqueadoHasta?: Date;
  /** Reenvíos manuales desde el panel. */
  reenvios?: number;
};

const db = conIndices("inscripcion-correos", (d: Db) => {
  const c = d.collection<RegistroCorreo>(COL_CORREOS);
  return Promise.all([
    c.createIndex({ inscripcionId: 1, tipo: 1 }, { unique: true, name: "uno_por_inscripcion_y_tipo" }),
    // Contador del tablero: pendientes y fallidos por país.
    c.createIndex({ convocatoria: 1, estado: 1, pais: 1 }),
  ]);
});

async function col() {
  return (await db()).collection<RegistroCorreo>(COL_CORREOS);
}

/** Crea el registro si no existe (idempotente). Devuelve el registro vigente, siempre con la dirección actual de la inscripción. */
export async function asegurarRegistro(base: Omit<RegistroCorreo, "estado" | "intentos" | "creadoEn" | "actualizadoEn">, ahora: Date): Promise<RegistroCorreo> {
  const c = await col();
  const filtro = { inscripcionId: base.inscripcionId, tipo: base.tipo };
  try {
    await c.updateOne(filtro, { $setOnInsert: { ...base, estado: "pendiente", intentos: 0, creadoEn: ahora, actualizadoEn: ahora } }, { upsert: true });
  } catch (e) {
    // Dos procesos crearon el mismo registro a la vez: el otro ganó, sirve igual.
    if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
  }
  // Si Administración corrigió la dirección, lo que falte por enviar sale a la nueva.
  await c.updateOne({ ...filtro, destinatario: { $ne: base.destinatario }, estado: { $in: ["pendiente", "fallido"] } }, { $set: { destinatario: base.destinatario } });
  return (await c.findOne(filtro))!;
}

/**
 * Toma el registro para enviarlo: solo si está pendiente (o quedó "enviando" con el plazo vencido, p. ej. si la
 * función se cortó). Así dos procesos no envían el mismo correo a la vez. null = otro lo tiene o ya terminó.
 */
export async function tomar(id: ObjectId, ahora: Date, plazoMs: number): Promise<RegistroCorreo | null> {
  return (await col()).findOneAndUpdate(
    { _id: id, $or: [{ estado: "pendiente" }, { estado: "enviando", bloqueadoHasta: { $lt: ahora } }] },
    { $set: { estado: "enviando", bloqueadoHasta: new Date(ahora.getTime() + plazoMs), actualizadoEn: ahora } },
    { returnDocument: "after" },
  );
}

export async function actualizar(id: ObjectId, set: Partial<RegistroCorreo>, quitar: (keyof RegistroCorreo)[] = []): Promise<void> {
  await (await col()).updateOne({ _id: id }, { $set: set, ...(quitar.length ? { $unset: Object.fromEntries(quitar.map((k) => [k, ""])) } : {}) });
}

/** Deja el registro listo para un envío nuevo (reenvío manual desde el panel). */
export async function reiniciar(id: ObjectId, destinatario: string, ahora: Date): Promise<void> {
  await (await col()).updateOne(
    { _id: id, estado: { $ne: "enviando" } },
    { $set: { estado: "pendiente", destinatario, intentos: 0, actualizadoEn: ahora }, $inc: { reenvios: 1 }, $unset: { bloqueadoHasta: "", ultimoError: "" } },
  );
}

export async function deInscripcion(inscripcionId: ObjectId): Promise<RegistroCorreo[]> {
  return (await col()).find({ inscripcionId }).sort({ tipo: 1 }).toArray();
}

/** Correos sin enviar (pendientes, tomados o fallidos) en los países dados. */
export async function contarSinEnviar(convocatoria: string, paises: readonly PaisSlug[]): Promise<{ pendientes: number; fallidos: number }> {
  if (!paises.length) return { pendientes: 0, fallidos: 0 };
  const filtro: Filter<RegistroCorreo> = { convocatoria, pais: { $in: [...paises] }, estado: { $in: ["pendiente", "enviando", "fallido"] } };
  const filas = await (await col()).aggregate<{ _id: EstadoCorreo; n: number }>([{ $match: filtro }, { $group: { _id: "$estado", n: { $sum: 1 } } }]).toArray();
  const n = (e: EstadoCorreo) => filas.find((f) => f._id === e)?.n ?? 0;
  return { pendientes: n("pendiente") + n("enviando"), fallidos: n("fallido") };
}

/** Inscripciones con algún correo de confirmación que no salió. */
export async function inscripcionesConCorreoFallido(convocatoria: string, paises: readonly PaisSlug[]): Promise<ObjectId[]> {
  return paises.length ? (await col()).distinct("inscripcionId", { convocatoria, estado: "fallido", pais: { $in: [...paises] } }) : [];
}
