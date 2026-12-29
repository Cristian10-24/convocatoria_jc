// Acceso a datos del módulo de inscripción. Colección propia con prefijo `insc_`.
import "server-only";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import type { PaisSlug } from "@/shared/config/paises";
import { conIndices } from "@/shared/db/mongo";
import type { Alerta } from "./config/alertas";
import type { CampoEditable } from "./config/editables";
import type { DatosInscripcion } from "./schema";

export const COLECCION = "insc_inscripciones";

/** Qué aceptó la persona: clave del consentimiento, respuesta, versión del texto y fecha. No se modifica después. */
export type Consentimiento = { clave: string; respuesta: boolean; version: string; fecha: Date };

export type Inscripcion = DatosInscripcion & {
  /** Datos que Administración corrigió desde el panel, con el valor que tenían. */
  cambios?: { campo: CampoEditable; antes: string; por: string; usuarioId: string; en: Date }[];
  /** Cuántas veces se corrigió: evita que dos personas se pisen. */
  edicion?: number;
  _id: ObjectId;
  radicado: string;
  convocatoria: string;
  pais: PaisSlug;
  alertas: Alerta[];
  /** Numeración y número del documento (ver claveDocumento). Las anteriores a dic. 2026 no lo traen. */
  claveDocumento?: string;
  /** El correo, solo si el país exigía uno por inscripción: el índice único impide dos envíos a la vez. */
  correoReservado?: string;
  versionAutorizacion: string;
  versionAutorizacionAcudiente?: string;
  /** Consentimientos con versión y fecha. Las inscripciones anteriores al rediseño no lo traen: se deducen de versionAutorizacion. */
  consentimientos?: Consentimiento[];
  /** 1 = formulario anterior (una casilla); 2 = formulario 2027. */
  formato?: 1 | 2;
  /** Versión del formulario con la que respondió. Sin número, la del código. */
  formulario?: number;
  creadoEn: Date;
  origen: { utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_content?: string; utm_term?: string; utm_id?: string; fbclid?: string; origen?: string; ubicacion?: string };
  /** Clave que manda el navegador por cada intento de envío: reintentar el mismo envío no duplica. */
  idempotencia?: string;
  /** Llegó en la prórroga del cierre: con qué se comprobó que había empezado antes (plazo.ts). */
  prorroga?: "pase" | "borrador" | "sesion";
  ipHash: string;
  userAgent: string;
  /** Solo en datos falsos de `npm run semilla:demo` (para poder borrarlos sin tocar los reales). */
  demo?: true;
};

const db = conIndices("inscripcion", (d: Db) => {
  const c = d.collection<Inscripcion>(COLECCION);
  return Promise.all([
    // Una inscripción por persona y convocatoria (decisión 4).
    c.createIndex({ convocatoria: 1, pais: 1, tipoDocumento: 1, documento: 1 }, { unique: true, name: "unica_por_documento" }),
    // La misma persona con otro tipo de documento (tarjeta de identidad y después cédula).
    c.createIndex({ convocatoria: 1, pais: 1, claveDocumento: 1 }, { unique: true, name: "unica_por_numero", partialFilterExpression: { claveDocumento: { $type: "string" } } }),
    c.createIndex({ convocatoria: 1, correoReservado: 1 }, { unique: true, name: "correo_reservado", partialFilterExpression: { correoReservado: { $type: "string" } } }),
    c.createIndex({ radicado: 1 }, { unique: true, name: "radicado_unico" }),
    c.createIndex({ idempotencia: 1 }, { unique: true, name: "idempotencia_unica", partialFilterExpression: { idempotencia: { $type: "string" } } }),
    // Panel: filtros por país/sede/ciudad y series por fecha.
    c.createIndex({ convocatoria: 1, pais: 1, sede: 1, ciudad: 1, creadoEn: -1 }),
    c.createIndex({ convocatoria: 1, creadoEn: -1 }),
    c.createIndex({ convocatoria: 1, correo: 1 }),
    c.createIndex({ convocatoria: 1, "alertas.codigo": 1 }),
  ]);
});

export async function coleccion() {
  return (await db()).collection<Inscripcion>(COLECCION);
}

/** ¿Hay otra inscripción con este correo en la convocatoria? */
export async function existeCorreo(convocatoria: string, correo: string): Promise<boolean> {
  return (await (await coleccion()).countDocuments({ convocatoria, correo }, { limit: 1 })) > 0;
}

export type ResultadoInsercion =
  | { ok: true }
  | { ok: false; motivo: "documento" | "radicado" | "idempotencia" | "correo" };

/** Inserta; si choca con un índice único, dice cuál. */
export async function insertar(doc: Inscripcion): Promise<ResultadoInsercion> {
  try {
    await (await coleccion()).insertOne(doc);
    return { ok: true };
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) {
      const clave = Object.keys((e.keyPattern as Record<string, unknown> | undefined) ?? {});
      if (clave.includes("radicado")) return { ok: false, motivo: "radicado" };
      if (clave.includes("idempotencia")) return { ok: false, motivo: "idempotencia" };
      if (clave.includes("correoReservado")) return { ok: false, motivo: "correo" };
      return { ok: false, motivo: "documento" };
    }
    throw e;
  }
}

// Un índice parcial con `$type: "string"` solo se usa si la consulta también lo dice; sin eso, Mongo recorre todas las
// inscripciones en cada envío (prueba de carga, dic. 2026).
const deTexto = (valor: string) => ({ $eq: valor, $type: "string" as const });

export async function buscarPorIdempotencia(idempotencia: string) {
  return (await coleccion()).findOne({ idempotencia: deTexto(idempotencia) }, { projection: { radicado: 1, nombres: 1, documento: 1, tipoDocumento: 1, pais: 1 } });
}

export type Documento = { tipoDocumento: string; documento: string; claveDocumento: string };

/** La inscripción de esa persona en el país, aunque se haya inscrito con otro tipo de documento. */
export async function buscarPorDocumento(convocatoria: string, pais: PaisSlug, d: Documento) {
  const base = { convocatoria, pais };
  // Cada opción repite el país y la convocatoria: así cada una usa su índice único y lee una sola inscripción.
  return (await coleccion()).findOne(
    { $or: [{ ...base, claveDocumento: deTexto(d.claveDocumento) }, { ...base, tipoDocumento: d.tipoDocumento, documento: d.documento }] },
    { projection: { radicado: 1, idempotencia: 1, nombres: 1, fechaNacimiento: 1, correo: 1 } },
  );
}

export function nuevoId(): ObjectId {
  return new ObjectId();
}
