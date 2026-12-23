// Corrige la dirección de una inscripción (solo Administración). Guarda la anterior con quién la cambió y cuándo.
import "server-only";
import { ObjectId } from "mongodb";
import { entorno } from "@/shared/config/env";
import { coleccion } from "../repository";

/** false: la inscripción no existe o alguien cambió la dirección al mismo tiempo. `correo` ya viene validado. */
export async function corregirCorreo(id: string, correo: string, actor: { id: string; nombre: string }): Promise<boolean> {
  const col = await coleccion(), filtro = { _id: new ObjectId(id), convocatoria: entorno().CONVOCATORIA_ID };
  const actual = await col.findOne(filtro, { projection: { correo: 1 } });
  if (!actual) return false;
  if (actual.correo === correo) return true;
  const r = await col.updateOne({ ...filtro, correo: actual.correo }, { $set: { correo }, $push: { correosAnteriores: { correo: actual.correo, por: actor.nombre, usuarioId: actor.id, en: new Date() } } });
  return r.modifiedCount === 1;
}
