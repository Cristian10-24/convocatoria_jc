// Accesos a la prueba. Cada archivo es una importación con su número, y cada acceso pertenece a una. El acceso que vale es
// el de la importación aplicada más reciente que incluye a la persona: así aplicar y deshacer son un solo cambio de
// estado, sin importaciones a medias aunque el servidor se caiga mientras guarda.
import "server-only";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import type { Actor } from "../tipos";

export const COL_IMPORTACIONES = "sel_importaciones";
export const COL_ACCESOS = "sel_accesos";
export const COL_DESCARGAS = "sel_descargas";

export type Importacion = {
  _id: ObjectId;
  convocatoria: string;
  tipo: "accesos";
  /** Consecutivo. Con el índice único impide que dos personas importen a la vez. */
  numero: number;
  estado: "preparando" | "aplicada" | "deshecha";
  archivo: string;
  personas: number;
  fuera: number;
  por: string;
  usuarioId: string;
  creadoEn: Date;
  deshecha?: { por: string; usuarioId: string; en: Date };
};
export type Acceso = {
  _id: ObjectId;
  convocatoria: string;
  importacion: ObjectId;
  inscripcion: string;
  /** Usuario, contraseña y enlace. Se abre solo con ACCESOS_CLAVE (cifrado.ts). */
  cifrado: string;
  huellaUsuario: string;
};
export type Descarga = { _id: ObjectId; convocatoria: string; personas: number; por: string; usuarioId: string; creadoEn: Date };

const db = conIndices("seleccion_accesos", (d: Db) => Promise.all([
  d.collection<Importacion>(COL_IMPORTACIONES).createIndex({ convocatoria: 1, tipo: 1, numero: 1 }, { unique: true, name: "una_importacion_a_la_vez" }),
  d.collection<Acceso>(COL_ACCESOS).createIndex({ importacion: 1, inscripcion: 1 }, { unique: true, name: "un_acceso_por_importacion" }),
  d.collection<Acceso>(COL_ACCESOS).createIndex({ convocatoria: 1, inscripcion: 1 }),
  d.collection<Descarga>(COL_DESCARGAS).createIndex({ convocatoria: 1, creadoEn: -1 }),
]));
const importaciones = async () => (await db()).collection<Importacion>(COL_IMPORTACIONES);
const accesos = async () => (await db()).collection<Acceso>(COL_ACCESOS);
const descargas = async () => (await db()).collection<Descarga>(COL_DESCARGAS);
const deEsta = () => ({ convocatoria: entorno().CONVOCATORIA_ID, tipo: "accesos" as const });

/** De la más reciente a la más antigua, en cualquier estado. */
export async function leerImportaciones(): Promise<Importacion[]> {
  return (await importaciones()).find(deEsta()).sort({ numero: -1 }).toArray();
}

export type Vigente = { importacion: ObjectId; huellaUsuario: string };
/** El acceso que vale para cada inscripción, sin el texto cifrado. */
export async function vigentes(lista: Importacion[]): Promise<Map<string, Vigente>> {
  const aplicadas = lista.filter((i) => i.estado === "aplicada");
  if (!aplicadas.length) return new Map();
  const orden = new Map(aplicadas.map((i) => [i._id.toHexString(), i.numero]));
  const docs = await (await accesos()).find({ importacion: { $in: aplicadas.map((i) => i._id) } }, { projection: { _id: 0, importacion: 1, inscripcion: 1, huellaUsuario: 1 } }).toArray();
  docs.sort((a, b) => orden.get(a.importacion.toHexString())! - orden.get(b.importacion.toHexString())!);
  return new Map(docs.map((d) => [d.inscripcion, { importacion: d.importacion, huellaUsuario: d.huellaUsuario }]));
}

export async function buscarAcceso(importacion: ObjectId, inscripcion: string): Promise<Acceso | null> {
  return (await accesos()).findOne({ importacion, inscripcion });
}

/** Guarda los accesos y solo al final los activa. Devuelve su id; null: otra persona importó o está importando. */
export async function guardarImportacion(datos: Pick<Importacion, "numero" | "archivo" | "fuera" | "por" | "usuarioId" | "creadoEn">, lista: Pick<Acceso, "inscripcion" | "cifrado" | "huellaUsuario">[]): Promise<string | null> {
  const importacion: Importacion = { _id: new ObjectId(), ...deEsta(), ...datos, estado: "preparando", personas: lista.length };
  try {
    await (await importaciones()).insertOne(importacion);
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return null;
    throw e;
  }
  try {
    await (await accesos()).insertMany(lista.map((a) => ({ _id: new ObjectId(), convocatoria: importacion.convocatoria, importacion: importacion._id, ...a })), { ordered: false });
    const r = await (await importaciones()).updateOne({ _id: importacion._id, estado: "preparando" }, { $set: { estado: "aplicada" } });
    return r.modifiedCount === 1 ? importacion._id.toHexString() : null;
  } catch (e) {
    // Lo que alcanzó a guardarse no vale (sigue «preparando»). Se borra para que otro intento no tenga que esperar.
    await borrarImportacion(importacion._id).catch(() => {});
    throw e;
  }
}

async function borrarImportacion(id: ObjectId): Promise<void> {
  // Si la activación sí llegó a la base, no se toca.
  const r = await (await importaciones()).updateOne({ _id: id, estado: "preparando" }, { $set: { estado: "deshecha" } });
  if (r.modifiedCount) await (await accesos()).deleteMany({ importacion: id });
}

/** Retira una importación que quedó a medias (el servidor se detuvo mientras guardaba). */
export const descartarImportacion = borrarImportacion;

/** Deshace la importación y borra sus credenciales. false: ya no estaba aplicada. */
export async function deshacerImportacion(id: ObjectId, actor: Actor, ahora: Date): Promise<boolean> {
  const r = await (await importaciones()).updateOne({ _id: id, ...deEsta(), estado: "aplicada" }, { $set: { estado: "deshecha", deshecha: { por: actor.nombre, usuarioId: actor.id, en: ahora } } });
  if (!r.modifiedCount) return false;
  // Ya no valen: borrarlas es limpieza y no cambia el resultado.
  await (await accesos()).deleteMany({ importacion: id }).catch((e: unknown) => console.error("[accesos] No se borraron las credenciales deshechas:", e instanceof Error ? e.name : "error"));
  return true;
}

export async function guardarDescarga(actor: Actor, personas: number): Promise<void> {
  await (await descargas()).insertOne({ _id: new ObjectId(), convocatoria: entorno().CONVOCATORIA_ID, personas, por: actor.nombre, usuarioId: actor.id, creadoEn: new Date() });
}
export async function ultimaDescarga(): Promise<Descarga | null> {
  return (await descargas()).findOne({ convocatoria: entorno().CONVOCATORIA_ID }, { sort: { creadoEn: -1 } });
}
