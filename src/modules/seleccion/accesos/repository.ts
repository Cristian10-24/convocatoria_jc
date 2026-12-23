// Accesos a la prueba (las credenciales van cifradas; ver ../cargas.ts) y registro de las descargas de la fase 2.
import "server-only";
import { ObjectId, type Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import { buscarFila, filasAplicadas, leerCargas, type FilaGuardada, type Importacion } from "../cargas";
import type { Actor } from "../tipos";

export { COL_ACCESOS, COL_IMPORTACIONES, type Importacion } from "../cargas";
export const COL_DESCARGAS = "sel_descargas";

export type Acceso = {
  inscripcion: string;
  /** Usuario, contraseña y enlace. Se abre solo con ACCESOS_CLAVE (cifrado.ts). */
  cifrado: string;
  huellaUsuario: string;
};
/** `tipo`: sin valor, la lista para crear los accesos. */
export type Descarga = { _id: ObjectId; convocatoria: string; tipo?: "respuestas"; personas: number; por: string; usuarioId: string; creadoEn: Date };

const db = conIndices("seleccion_descargas", (d: Db) => d.collection<Descarga>(COL_DESCARGAS).createIndex({ convocatoria: 1, creadoEn: -1 }));
const descargas = async () => (await db()).collection<Descarga>(COL_DESCARGAS);

export const leerImportaciones = (): Promise<Importacion[]> => leerCargas("accesos");

export type Vigente = { importacion: ObjectId; huellaUsuario: string };
/** El acceso que vale para cada inscripción (o solo para una), sin el texto cifrado. */
export async function vigentes(lista: Importacion[], inscripcion?: string): Promise<Map<string, Vigente>> {
  const filas = await filasAplicadas<Acceso>("accesos", lista, ["huellaUsuario"], inscripcion);
  return new Map(filas.map((f) => [f.inscripcion, { importacion: f.carga._id, huellaUsuario: f.huellaUsuario }]));
}
export const buscarAcceso = (importacion: ObjectId, inscripcion: string): Promise<FilaGuardada<Acceso> | null> => buscarFila<Acceso>("accesos", importacion, inscripcion);

export async function guardarDescarga(actor: Actor, personas: number, tipo?: "respuestas"): Promise<void> {
  await (await descargas()).insertOne({ _id: new ObjectId(), convocatoria: entorno().CONVOCATORIA_ID, ...(tipo ? { tipo } : {}), personas, por: actor.nombre, usuarioId: actor.id, creadoEn: new Date() });
}
export async function ultimaDescarga(tipo?: "respuestas"): Promise<Descarga | null> {
  return (await descargas()).findOne({ convocatoria: entorno().CONVOCATORIA_ID, tipo: tipo ?? { $exists: false } }, { sort: { creadoEn: -1 } });
}
