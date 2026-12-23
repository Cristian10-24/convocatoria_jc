// Archivos que se suben en la fase 2: accesos a la prueba, resultados y valoraciones de las respuestas. Cada archivo es una
// importación con su número, y cada fila pertenece a una. Vale la fila de la importación aplicada más reciente que incluye a
// la persona: así aplicar y deshacer son un solo cambio de estado, sin importaciones a medias aunque el servidor se caiga.
import "server-only";
import { MongoServerError, ObjectId, type Db, type Document } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import type { Actor } from "./tipos";

export const COL_IMPORTACIONES = "sel_importaciones";
export const COL_ACCESOS = "sel_accesos";
export const COL_PUNTAJES = "sel_puntajes_prueba";
export const COL_VALORACIONES = "sel_valoraciones";

export type TipoCarga = "accesos" | "resultados" | "valoraciones";
const COLECCION: Record<TipoCarga, string> = { accesos: COL_ACCESOS, resultados: COL_PUNTAJES, valoraciones: COL_VALORACIONES };

export type Importacion = {
  _id: ObjectId;
  convocatoria: string;
  tipo: TipoCarga;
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
export type Fila = { inscripcion: string };
export type FilaGuardada<T extends Fila> = T & { _id: ObjectId; convocatoria: string; importacion: ObjectId };

/** Una importación que sigue «preparando» después de esto se detuvo a la mitad: la función dura máximo un minuto. */
const MS_A_MEDIAS = 5 * 60_000;

const db = conIndices("seleccion_accesos", (d: Db) => Promise.all([
  d.collection<Importacion>(COL_IMPORTACIONES).createIndex({ convocatoria: 1, tipo: 1, numero: 1 }, { unique: true, name: "una_importacion_a_la_vez" }),
  ...Object.values(COLECCION).flatMap((c) => [
    d.collection(c).createIndex({ importacion: 1, inscripcion: 1 }, { unique: true, name: "un_acceso_por_importacion" }),
    d.collection(c).createIndex({ convocatoria: 1, inscripcion: 1 }),
  ]),
]));
const importaciones = async () => (await db()).collection<Importacion>(COL_IMPORTACIONES);
const filasDe = async (tipo: TipoCarga) => (await db()).collection<Document>(COLECCION[tipo]);
const deEsta = (tipo: TipoCarga) => ({ convocatoria: entorno().CONVOCATORIA_ID, tipo });

/** De la más reciente a la más antigua, en cualquier estado. */
export async function leerCargas(tipo: TipoCarga): Promise<Importacion[]> {
  return (await importaciones()).find(deEsta(tipo)).sort({ numero: -1 }).toArray();
}

/** Las filas de las importaciones aplicadas (o solo las de una persona), de la más antigua a la más reciente. */
export async function filasAplicadas<T extends Fila>(tipo: TipoCarga, lista: Importacion[], campos: (keyof T & string)[], inscripcion?: string): Promise<(T & { carga: Importacion })[]> {
  const aplicadas = new Map(lista.filter((i) => i.estado === "aplicada").map((i) => [i._id.toHexString(), i]));
  if (!aplicadas.size) return [];
  const docs = await (await filasDe(tipo))
    .find({ importacion: { $in: [...aplicadas.values()].map((i) => i._id) }, ...(inscripcion ? { inscripcion } : {}) }, { projection: { _id: 0, importacion: 1, inscripcion: 1, ...Object.fromEntries(campos.map((c) => [c, 1])) }, batchSize: 5000 })
    .toArray();
  return docs
    .map(({ importacion, ...d }) => ({ ...(d as unknown as T), carga: aplicadas.get((importacion as ObjectId).toHexString())! }))
    .sort((a, b) => a.carga.numero - b.carga.numero);
}
export async function buscarFila<T extends Fila>(tipo: TipoCarga, importacion: ObjectId, inscripcion: string): Promise<FilaGuardada<T> | null> {
  return (await filasDe(tipo)).findOne({ importacion, inscripcion }) as Promise<FilaGuardada<T> | null>;
}

type Datos = { archivo: string; fuera: number };
/**
 * Guarda las filas y solo al final las activa. `previas` es la lista con la que se revisó el archivo: si alguien importó
 * después, o está importando, no se guarda nada y devuelve null.
 */
export async function guardarCarga<T extends Fila>(tipo: TipoCarga, previas: Importacion[], actor: Actor, datos: Datos, lista: T[], ahora: Date): Promise<{ id: string; numero: number } | null> {
  const aMedias = previas.filter((i) => i.estado === "preparando");
  if (aMedias.some((i) => ahora.getTime() - i.creadoEn.getTime() < MS_A_MEDIAS)) return null;
  for (const i of aMedias) await descartar(i);
  const importacion: Importacion = {
    _id: new ObjectId(), ...deEsta(tipo), numero: (previas[0]?.numero ?? 0) + 1, estado: "preparando", archivo: datos.archivo.replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, 120) || "archivo",
    personas: lista.length, fuera: datos.fuera, por: actor.nombre, usuarioId: actor.id, creadoEn: ahora,
  };
  try {
    await (await importaciones()).insertOne(importacion);
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return null;
    throw e;
  }
  try {
    await (await filasDe(tipo)).insertMany(lista.map((f) => ({ _id: new ObjectId(), convocatoria: importacion.convocatoria, importacion: importacion._id, ...f })), { ordered: false });
    const r = await (await importaciones()).updateOne({ _id: importacion._id, estado: "preparando" }, { $set: { estado: "aplicada" } });
    return r.modifiedCount === 1 ? { id: importacion._id.toHexString(), numero: importacion.numero } : null;
  } catch (e) {
    // Lo que alcanzó a guardarse no vale (sigue «preparando»). Se borra para que otro intento no tenga que esperar.
    await descartar(importacion).catch(() => {});
    throw e;
  }
}

async function descartar({ _id, tipo }: Importacion): Promise<void> {
  // Si la activación sí llegó a la base, no se toca.
  const r = await (await importaciones()).updateOne({ _id, estado: "preparando" }, { $set: { estado: "deshecha" } });
  if (r.modifiedCount) await (await filasDe(tipo)).deleteMany({ importacion: _id });
}

/** Deshace la última importación aplicada. `id` es la que la persona vio en pantalla; null si ya no es la última. */
export async function deshacerUltimaCarga(tipo: TipoCarga, actor: Actor, id: string, ahora: Date): Promise<Importacion | null> {
  const ultima = (await leerCargas(tipo)).find((i) => i.estado === "aplicada");
  if (!ultima || ultima._id.toHexString() !== id) return null;
  const r = await (await importaciones()).updateOne({ _id: ultima._id, estado: "aplicada" }, { $set: { estado: "deshecha", deshecha: { por: actor.nombre, usuarioId: actor.id, en: ahora } } });
  if (!r.modifiedCount) return null;
  // Ya no valen: borrarlas es limpieza y no cambia el resultado.
  await (await filasDe(tipo)).deleteMany({ importacion: ultima._id }).catch((e: unknown) => console.error(`[cargas] No se borraron las filas deshechas (${tipo}):`, e instanceof Error ? e.name : "error"));
  return ultima;
}
