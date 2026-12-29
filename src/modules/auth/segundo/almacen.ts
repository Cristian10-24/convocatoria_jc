// Colecciones del segundo paso: `auth_segundo` (un documento por usuario, con la clave cifrada y las huellas de los
// códigos de recuperación) y `auth_ajustes` (si es obligatorio). Van aparte de `auth_usuarios` para que ninguna consulta
// de usuarios traiga la clave.
import "server-only";
import { ObjectId } from "mongodb";
import { getDb } from "@/shared/db/mongo";
import { COL_USUARIOS, type Usuario } from "../repository";

export const COL_SEGUNDO = "auth_segundo";
export const COL_AJUSTES = "auth_ajustes";

export type Segundo = {
  _id: ObjectId;
  /** Clave en uso, cifrada. Falta mientras la persona no confirme el primer código. */
  clave?: string;
  /** Último periodo usado: un código vale una sola vez. */
  ultimoPaso?: number;
  recuperacion?: string[];
  activoDesde?: Date;
  /** Clave que se está activando, hasta que la persona escriba un código correcto. */
  pendiente?: { clave: string; vence: Date };
};
type Ajustes = { _id: "acceso"; exigirSegundo: boolean; por: string; en: Date };

const segundos = async () => (await getDb()).collection<Segundo>(COL_SEGUNDO);
const usuarios = async () => (await getDb()).collection<Usuario>(COL_USUARIOS);
const ajustes = async () => (await getDb()).collection<Ajustes>(COL_AJUSTES);

export const leerSegundo = async (id: string): Promise<Segundo | null> => (await segundos()).findOne({ _id: new ObjectId(id) });

export async function guardarPendiente(id: string, clave: string, vence: Date): Promise<void> {
  await (await segundos()).updateOne({ _id: new ObjectId(id) }, { $set: { pendiente: { clave, vence } } }, { upsert: true });
}

/** Pasa la clave pendiente a clave en uso. False si mientras tanto se pidió otra. */
export async function activar(id: string, clave: string, paso: number, recuperacion: string[], ahora: Date): Promise<boolean> {
  const r = await (await segundos()).updateOne(
    { _id: new ObjectId(id), "pendiente.clave": clave },
    { $set: { clave, ultimoPaso: paso, recuperacion, activoDesde: ahora }, $unset: { pendiente: "" } },
  );
  if (r.matchedCount !== 1) return false;
  // Cierra las demás sesiones: se abrieron sin el segundo paso.
  await (await usuarios()).updateOne({ _id: new ObjectId(id) }, { $set: { segundoPaso: true }, $inc: { tokenVersion: 1 } });
  return true;
}

/** Marca el periodo como usado, en una sola operación: de dos ingresos a la vez con el mismo código entra uno. */
export async function usarPaso(id: string, clave: string, paso: number): Promise<boolean> {
  const r = await (await segundos()).updateOne({ _id: new ObjectId(id), clave, ultimoPaso: { $lt: paso } }, { $set: { ultimoPaso: paso } });
  return r.modifiedCount === 1;
}

/** Gasta un código de recuperación. Devuelve cuántos quedan, o null si no existe. */
export async function usarRecuperacion(id: string, huella: string): Promise<number | null> {
  const d = await (await segundos()).findOneAndUpdate({ _id: new ObjectId(id), recuperacion: huella }, { $pull: { recuperacion: huella } }, { returnDocument: "after" });
  return d ? (d.recuperacion?.length ?? 0) : null;
}

export async function cambiarRecuperacion(id: string, recuperacion: string[]): Promise<boolean> {
  const r = await (await segundos()).updateOne({ _id: new ObjectId(id), clave: { $exists: true } }, { $set: { recuperacion } });
  return r.matchedCount === 1;
}

/** Quita el segundo paso y cierra las sesiones. False si no lo tenía. */
export async function quitar(id: string): Promise<boolean> {
  const _id = new ObjectId(id);
  const r = await (await usuarios()).updateOne({ _id, segundoPaso: true }, { $set: { segundoPaso: false }, $inc: { tokenVersion: 1 } });
  await (await segundos()).deleteOne({ _id });
  return r.matchedCount === 1;
}

export const esObligatorio = async (): Promise<boolean> => (await (await ajustes()).findOne({ _id: "acceso" }))?.exigirSegundo === true;

export async function guardarObligatorio(exigirSegundo: boolean, por: string, en: Date): Promise<void> {
  await (await ajustes()).updateOne({ _id: "acceso" }, { $set: { exigirSegundo, por, en } }, { upsert: true });
}
