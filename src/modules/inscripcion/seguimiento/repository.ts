// Seguimiento propio del formulario: un documento por sesión (colección insc_seguimiento) que se actualiza con $max,
// $set, $addToSet e $inc. Anónimo: sin IP, sin cookies, sin respuestas. Se borra solo 1 año después de la última
// actividad (TTL).
import "server-only";
import type { Db, Filter, UpdateFilter } from "mongodb";
import type { PaisSlug } from "@/shared/config/paises";
import { conIndices } from "@/shared/db/mongo";
import type { CuerpoSeguimiento } from "./contrato";

export const COL_SEGUIMIENTO = "insc_seguimiento";
export const DIAS_CONSERVACION = 365;

export type Dispositivo = "movil" | "tableta" | "escritorio";

export type SesionSeguimiento = {
  _id: string;
  convocatoria: string;
  pais: PaisSlug;
  creadoEn: Date;
  actualizadoEn: Date;
  dispositivo: Dispositivo;
  utm?: { source?: string; medium?: string; campaign?: string; content?: string; term?: string; id?: string };
  /** Desde dónde abrió el formulario (landing_pais…) y ubicación del botón (hero_slide_1, nav…). */
  origen?: string;
  ubicacion?: string;
  sede?: string;
  /** Número del paso más avanzado que vio. */
  pasoMax?: number;
  pasosVistos?: string[];
  pasosCompletados?: string[];
  retrocesos?: number;
  /** Errores de validación por paso y campo (cantidad de veces). */
  errores?: Record<string, Record<string, number>>;
  retomada?: boolean;
  enviada?: boolean;
  finalizada?: boolean;
  finalizadaEn?: Date;
};

const db = conIndices("inscripcion-seguimiento", (d: Db) => {
  const c = d.collection<SesionSeguimiento>(COL_SEGUIMIENTO);
  return Promise.all([
    c.createIndex({ convocatoria: 1, pais: 1, creadoEn: -1 }),
    c.createIndex({ convocatoria: 1, "utm.campaign": 1 }),
    c.createIndex({ actualizadoEn: 1 }, { expireAfterSeconds: DIAS_CONSERVACION * 86_400, name: "borrado_automatico" }),
  ]);
});

export async function coleccionSeguimiento() {
  return (await db()).collection<SesionSeguimiento>(COL_SEGUIMIENTO);
}

/** Dispositivo según el navegador (sin guardar el navegador). */
export function dispositivoDe(userAgent: string): Dispositivo {
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(userAgent)) return "tableta";
  if (/Mobi|Android|iPhone|iPod|Opera Mini|IEMobile/i.test(userAgent)) return "movil";
  return "escritorio";
}

/** Registra un evento en el documento de la sesión (lo crea si no existe). */
export async function registrarEvento(c: CuerpoSeguimiento, ctx: { convocatoria: string; dispositivo: Dispositivo; ahora: Date }): Promise<void> {
  const o = c.origen ?? {};
  const utm = Object.fromEntries(
    ([["source", o.utm_source], ["medium", o.utm_medium], ["campaign", o.utm_campaign], ["content", o.utm_content], ["term", o.utm_term], ["id", o.utm_id]] as const).filter(([, v]) => v),
  );
  const alta: Partial<SesionSeguimiento> = { convocatoria: ctx.convocatoria, pais: c.pais, creadoEn: ctx.ahora, dispositivo: ctx.dispositivo };
  if (Object.keys(utm).length) alta.utm = utm;
  if (o.origen) alta.origen = o.origen;
  if (o.ubicacion) alta.ubicacion = o.ubicacion;

  const set: Record<string, unknown> = { actualizadoEn: ctx.ahora };
  const update: UpdateFilter<SesionSeguimiento> & Record<string, unknown> = { $setOnInsert: alta, $set: set };
  const inc: Record<string, number> = {};
  if (c.sede) set.sede = c.sede;
  switch (c.evento) {
    case "retomada": set.retomada = true; break;
    case "paso_visto":
      if (c.paso) update.$addToSet = { pasosVistos: c.paso };
      if (c.numero) update.$max = { pasoMax: c.numero };
      break;
    case "paso_completado": if (c.paso) update.$addToSet = { pasosCompletados: c.paso }; break;
    case "paso_anterior": inc.retrocesos = 1; break;
    case "error_validacion":
      if (c.paso) for (const campo of c.campos ?? []) inc[`errores.${c.paso}.${campo}`] = (inc[`errores.${c.paso}.${campo}`] ?? 0) + 1;
      break;
    case "enviada": set.enviada = true; break;
    case "exitosa": set.finalizada = true; set.finalizadaEn = ctx.ahora; break;
    case "abierto": break;
  }
  if (Object.keys(inc).length) update.$inc = inc;
  // La sesión es de un solo país y una sola convocatoria: un evento de otro país no la toca.
  const filtro: Filter<SesionSeguimiento> = { _id: c.sesion };
  try {
    await (await coleccionSeguimiento()).updateOne(filtro, update, { upsert: true });
  } catch (e) {
    // Carrera entre dos eventos que crean la misma sesión a la vez: se reintenta una vez (ya existe).
    if ((e as { code?: number }).code === 11000) await (await coleccionSeguimiento()).updateOne(filtro, update);
    else throw e;
  }
}

/** Marca la sesión como finalizada desde el servidor (al guardar la inscripción). */
export async function marcarFinalizada(sesion: string, ahora = new Date()): Promise<void> {
  await (await coleccionSeguimiento()).updateOne({ _id: sesion }, { $set: { finalizada: true, enviada: true, finalizadaEn: ahora, actualizadoEn: ahora } });
}

/** Cuándo empezó la sesión, si completó al menos un paso (null si no). Para la prórroga del cierre. */
export async function inicioDeSesion(sesion: string, clave: { convocatoria: string; pais: PaisSlug }): Promise<Date | null> {
  const s = await (await coleccionSeguimiento()).findOne({ _id: sesion, ...clave, "pasosCompletados.0": { $exists: true } }, { projection: { creadoEn: 1 } });
  return s?.creadoEn ?? null;
}
