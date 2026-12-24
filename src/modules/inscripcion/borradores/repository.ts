// Borradores de inscripción (colección insc_borradores): datos de contacto de quien empezó y no terminó, para poder
// retomar y para recordatorios. Uno por convocatoria, país y persona: quienes comparten correo tienen cada quien el suyo
// (se distinguen por el avance del dispositivo y por el nombre). Se borran solos 60 días después del cierre (TTL).
import "server-only";
import { MongoServerError, ObjectId, type Collection, type Db, type Filter } from "mongodb";
import type { PaisSlug } from "@/shared/config/paises";
import { conIndices } from "@/shared/db/mongo";
import { mismoNombre, palabrasNombre } from "@/shared/validation/textos";

export const COL_BORRADORES = "insc_borradores";

export type EnvioRecordatorio = { enviadoEn: Date; estado: "enviado" | "fallido"; messageId?: string; error?: string; por: string };

export type Borrador = {
  _id: ObjectId;
  convocatoria: string;
  pais: PaisSlug;
  correo: string;
  /** Nombre normalizado, solo para el índice único. Los anteriores a dic. 2026 no lo traen. */
  persona?: string;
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
  /** Último envío de «Correos» que le escribió: el mismo no le escribe dos veces. */
  recordatorioLote?: string;
  primerRecordatorioEn?: Date;
  /** La persona pidió no recibir más recordatorios: se respeta siempre. */
  noRecordar?: boolean;
  /** Mientras se envía un recordatorio (evita dos envíos a la vez). */
  enviandoHasta?: Date;
  /** Fecha de borrado automático (TTL). */
  expiraEn: Date;
};

/** Quita el índice de cuando solo cabía un borrador por correo. Si ya no está, no hay nada que hacer. */
async function quitarIndiceAnterior(c: Collection<Borrador>): Promise<void> {
  try {
    await c.dropIndex("uno_por_correo");
  } catch (e) {
    // Sin poder quitarlo, todo sigue como antes: el segundo borrador de un correo compartido no se guarda.
    if (!(e instanceof MongoServerError && (e.code === 27 || e.code === 26))) console.error("[borradores] No se pudo quitar el índice anterior:", e instanceof Error ? e.name : "error");
  }
}

const db = conIndices("inscripcion-borradores", async (d: Db) => {
  const c = d.collection<Borrador>(COL_BORRADORES);
  await Promise.all([
    c.createIndex({ convocatoria: 1, pais: 1, correo: 1, persona: 1 }, { unique: true, name: "uno_por_persona" }),
    c.createIndex({ idLocal: 1 }, { sparse: true }),
    c.createIndex({ convocatoria: 1, pais: 1, estado: 1, ultimaActividad: -1 }),
    c.createIndex({ expiraEn: 1 }, { expireAfterSeconds: 0, name: "borrado_automatico" }),
  ]);
  await quitarIndiceAnterior(c);
});

export async function coleccionBorradores() {
  return (await db()).collection<Borrador>(COL_BORRADORES);
}

/** Personas distintas con un mismo correo, como máximo: evita llenar un buzón ajeno de borradores y recordatorios. */
export const MAX_POR_CORREO = 6;

type Clave = { convocatoria: string; pais: PaisSlug; correo: string };
type Persona = { nombres?: string; apellidos?: string; idLocal?: string };
const nombreDe = (p: Persona) => `${p.nombres ?? ""} ${p.apellidos ?? ""}`;
/** Manda el avance del dispositivo; sin él, el nombre (puede haber cambiado de celular). */
const elDe = <T extends Persona>(borradores: T[], p: Persona): T | undefined =>
  (p.idLocal ? borradores.find((b) => b.idLocal === p.idLocal) : undefined) ?? borradores.find((b) => mismoNombre(nombreDe(b), nombreDe(p)));

export async function guardar(
  clave: Clave,
  datos: Partial<Pick<Borrador, "nombres" | "apellidos" | "whatsapp" | "sede" | "utm" | "idLocal">> & { ultimoPaso: string },
  ctx: { ahora: Date; expiraEn: Date },
): Promise<void> {
  const set: Partial<Borrador> = { ultimoPaso: datos.ultimoPaso, ultimaActividad: ctx.ahora, expiraEn: ctx.expiraEn };
  for (const k of ["nombres", "apellidos", "whatsapp", "sede", "idLocal"] as const) if (datos[k]) set[k] = datos[k];
  const c = await coleccionBorradores();
  for (let intento = 0; intento < 2; intento++) {
    const delCorreo = await c.find(clave).sort({ creadoEn: 1 }).toArray();
    const propio = elDe(delCorreo, datos);
    if (propio) {
      // Un borrador ya completado no vuelve a «incompleto» (p. ej. si la persona abre otra vez el formulario).
      await c.updateOne({ _id: propio._id, estado: { $ne: "completado" } }, { $set: set });
      return;
    }
    if (delCorreo.length >= MAX_POR_CORREO) return;
    try {
      await c.insertOne({
        ...clave, ...set, _id: new ObjectId(), persona: palabrasNombre(nombreDe(datos)).join(" "), ultimoPaso: datos.ultimoPaso, ultimaActividad: ctx.ahora, expiraEn: ctx.expiraEn,
        creadoEn: ctx.ahora, estado: "incompleto", recordatoriosEnviados: 0,
        ...(datos.utm && Object.keys(datos.utm).length ? { utm: datos.utm } : {}),
        // El dueño del buzón ya pidió no recibir recordatorios: vale para todos los de ese correo.
        ...(delCorreo.some((b) => b.noRecordar) ? { noRecordar: true } : {}),
      });
      return;
    } catch (e) {
      // Dos guardados de la misma persona a la vez: el otro lo creó, se actualiza en la segunda vuelta.
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    }
  }
}

/** Marca como completados los borradores de quien terminó: el de su dispositivo y los suyos con ese correo. */
export async function marcarCompletado(clave: Clave, persona: Persona, ahora = new Date()): Promise<void> {
  const { convocatoria, pais, correo } = clave;
  const c = await coleccionBorradores();
  const abiertos = await c.find({ convocatoria, pais, estado: "incompleto", $or: [{ correo }, ...(persona.idLocal ? [{ idLocal: persona.idLocal }] : [])] }).toArray();
  const suyos = abiertos.filter((b) => (persona.idLocal && b.idLocal === persona.idLocal) || mismoNombre(nombreDe(b), nombreDe(persona)));
  if (suyos.length) await c.updateMany({ _id: { $in: suyos.map((b) => b._id) }, estado: "incompleto" }, { $set: { estado: "completado", completadoEn: ahora }, $unset: { enviandoHasta: "" } });
}

/** Cuándo empezó el primer borrador de ese correo (null si no hay). Para la prórroga del cierre. */
export async function creadoEnDeCorreo(clave: { convocatoria: string; pais: PaisSlug; correo: string }): Promise<Date | null> {
  return (await (await coleccionBorradores()).findOne(clave, { projection: { creadoEn: 1 }, sort: { creadoEn: 1 } }))?.creadoEn ?? null;
}

export async function porId(id: string): Promise<Borrador | null> {
  if (!ObjectId.isValid(id) || id.length !== 24) return null;
  return (await coleccionBorradores()).findOne({ _id: new ObjectId(id) });
}

/** Toma el borrador para enviarle un recordatorio, solo si corresponde. null = no corresponde o ya lo tiene otro. */
export async function tomarParaRecordatorio(id: ObjectId, filtroAlcance: Filter<Borrador>, max: number, ahora: Date, lote?: string): Promise<Borrador | null> {
  return (await coleccionBorradores()).findOneAndUpdate(
    {
      ...filtroAlcance,
      _id: id,
      estado: "incompleto",
      noRecordar: { $ne: true },
      recordatoriosEnviados: { $lt: max },
      $or: [{ enviandoHasta: { $exists: false } }, { enviandoHasta: { $lt: ahora } }],
    },
    { $set: { enviandoHasta: new Date(ahora.getTime() + 60_000), ...(lote ? { recordatorioLote: lote } : {}) } },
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

/** Vale para todos los borradores de ese correo en el país: quien lo pide es el dueño del buzón. */
export async function noRecordar(id: string): Promise<boolean> {
  const b = await porId(id);
  if (!b) return false;
  await (await coleccionBorradores()).updateMany({ convocatoria: b.convocatoria, pais: b.pais, correo: b.correo }, { $set: { noRecordar: true } });
  return true;
}
