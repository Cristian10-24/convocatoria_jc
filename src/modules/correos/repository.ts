// A quién se le envió cada correo de fase (`cor_mensajes`, uno por correo y persona). Nunca guarda la dirección ni el texto.
import "server-only";
import { createHash } from "node:crypto";
import { MongoServerError, type Db, type Filter } from "mongodb";
import { entorno } from "@/shared/config/env";
import type { Clave } from "@/shared/correos/plantillas";
import { conIndices } from "@/shared/db/mongo";
import type { ResultadoEnvio } from "@/shared/notificaciones/notificador";
import { DIAS_ENTRE_RECORDATORIOS, MAX_RECORDATORIOS } from "./reglas";
import type { Registro } from "./tipos";

export const COL_MENSAJES = "cor_mensajes";
export type Mensaje = {
  convocatoria: string; clave: Clave; inscripcion: string;
  /** «enviando»: lo tiene un proceso hasta `bloqueadoHasta`. */
  estado: "enviando" | "enviado" | "fallido";
  lote: string; por: string; envios: number;
  /** Para saber si la dirección cambió después de fallar. */
  huella: string;
  sobre?: string;
  creadoEn: Date; actualizadoEn: Date; bloqueadoHasta?: Date; enviadoEn?: Date; messageId?: string; ultimoError?: string;
};

const db = conIndices("correos_mensajes", (d: Db) => Promise.all([
  d.collection<Mensaje>(COL_MENSAJES).createIndex({ convocatoria: 1, clave: 1, inscripcion: 1 }, { unique: true, name: "uno_por_persona" }),
  d.collection<Mensaje>(COL_MENSAJES).createIndex({ convocatoria: 1, inscripcion: 1 }),
]));
const coleccion = async () => (await db()).collection<Mensaje>(COL_MENSAJES);
export const huellaDe = (correo: string): string => createHash("sha256").update(correo.trim().toLowerCase()).digest("base64url").slice(0, 16);

const aRegistro = (m: Mensaje): Registro => ({
  estado: m.estado, en: (m.estado === "enviado" ? (m.enviadoEn ?? m.actualizadoEn) : m.actualizadoEn).getTime(), envios: m.envios, lote: m.lote, huella: m.huella, ...(m.sobre ? { sobre: m.sobre } : {}), ...(m.ultimoError ? { error: m.ultimoError } : {}),
});
export async function leerRegistros(clave: Clave): Promise<Map<string, Registro>> {
  const docs = await (await coleccion()).find({ convocatoria: entorno().CONVOCATORIA_ID, clave }, { batchSize: 5000 }).toArray();
  return new Map(docs.map((m) => [m.inscripcion, aRegistro(m)]));
}
/** Los correos de fase de una persona, para su ficha. */
export async function mensajesDe(inscripcion: string): Promise<(Registro & { clave: Clave })[]> {
  const docs = await (await coleccion()).find({ convocatoria: entorno().CONVOCATORIA_ID, inscripcion }).sort({ creadoEn: 1 }).toArray();
  return docs.map((m) => ({ clave: m.clave, ...aRegistro(m) }));
}

type Toma = { clave: Clave; inscripcion: string; lote: string; por: string; huella: string; recordatorio: boolean; sobre?: string; /** Se repite sin límite, con este tiempo entre uno y otro. */ cadaMs?: number };
/** Reserva el envío. false: otro proceso lo tiene, este envío ya le escribió, o ya lo recibió. */
export async function tomarMensaje({ recordatorio, sobre, cadaMs, clave, inscripcion, ...t }: Toma, ahora: Date, plazoMs: number): Promise<boolean> {
  const id = { convocatoria: entorno().CONVOCATORIA_ID, clave, inscripcion };
  const yaPaso = new Date(ahora.getTime() - (cadaMs ?? DIAS_ENTRE_RECORDATORIOS * 86_400_000));
  const y: Filter<Mensaje>[] = [
    { $or: [{ estado: { $ne: "enviando" } }, { bloqueadoHasta: { $lt: ahora } }] }, { lote: { $ne: t.lote } },
    recordatorio ? { $or: [{ enviadoEn: { $exists: false } }, { enviadoEn: { $lte: yaPaso }, ...(cadaMs ? {} : { envios: { $lt: MAX_RECORDATORIOS } }) }, ...(sobre ? [{ sobre: { $ne: sobre } }] : [])] } : { enviadoEn: { $exists: false } },
  ];
  try {
    await (await coleccion()).updateOne({ ...id, $and: y }, { $set: { ...t, ...(sobre ? { sobre } : {}), estado: "enviando", bloqueadoHasta: new Date(ahora.getTime() + plazoMs), actualizadoEn: ahora }, $setOnInsert: { creadoEn: ahora, envios: 0 } }, { upsert: true });
    return true;
  } catch (e) {
    // El registro existe pero no cumple las condiciones: el índice único impide crear otro.
    if (e instanceof MongoServerError && e.code === 11000) return false;
    throw e;
  }
}
/** Cierra el envío, solo si sigue siendo de este lote. */
export async function cerrarMensaje(clave: Clave, inscripcion: string, lote: string, r: ResultadoEnvio, ahora: Date): Promise<void> {
  await (await coleccion()).updateOne(
    { convocatoria: entorno().CONVOCATORIA_ID, clave, inscripcion, lote, estado: "enviando" },
    r.ok
      ? { $set: { estado: "enviado", messageId: r.messageId, enviadoEn: ahora, actualizadoEn: ahora }, $inc: { envios: 1 }, $unset: { bloqueadoHasta: "", ultimoError: "" } }
      : { $set: { estado: "fallido", ultimoError: r.error.slice(0, 200), actualizadoEn: ahora }, $unset: { bloqueadoHasta: "" } },
  );
}
/** Alguna de estas personas ya tiene un correo con el resultado final, enviado o en camino. */
export async function yaAvisadas(inscripciones: string[]): Promise<boolean> {
  return (await (await coleccion()).countDocuments({ convocatoria: entorno().CONVOCATORIA_ID, inscripcion: { $in: inscripciones }, clave: { $regex: /^(f3-no|f4-|f5-)/ }, estado: { $ne: "fallido" } }, { limit: 1 })) > 0;
}
