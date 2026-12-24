// Lo que se guarda desde «Ciudades» del panel (colección `insc_ciudades`, un documento por convocatoria), con su historial en la
// misma operación. `version` evita que dos personas se pisen. Sin documento valen las ciudades del código.
import "server-only";
import { MongoServerError } from "mongodb";
import { entorno } from "@/shared/config/env";
import { getDb } from "@/shared/db/mongo";
import { Catalogo } from "./modelo";

export const COL_CIUDADES = "insc_ciudades";
export type CambioCiudades = { en: Date; por: string; usuarioId: string; cambio: string };
type DocCiudades = Catalogo & { _id: string; version: number; historial: CambioCiudades[] };
const MAX_HISTORIAL = 500;

const coleccion = async () => (await getDb()).collection<DocCiudades>(COL_CIUDADES);
const id = () => entorno().CONVOCATORIA_ID;

/** Versión 0 y null: nunca se ha guardado. Lo dañado se dice, no se tapa: con otras ciudades se recibirían inscripciones mal. */
export async function leerConVersion(): Promise<{ version: number; catalogo: Catalogo | null }> {
  const d = await (await coleccion()).findOne({ _id: id() }, { projection: { historial: 0 } });
  return d ? { version: d.version, catalogo: Catalogo.parse({ sedes: d.sedes, anteriores: d.anteriores }) } : { version: 0, catalogo: null };
}
export const leerCiudades = async (): Promise<Catalogo | null> => (await leerConVersion()).catalogo;

/** Guarda si nadie cambió las ciudades desde `version`. false: conflicto. */
export async function guardarCiudades(version: number, c: Catalogo, cambio: CambioCiudades): Promise<boolean> {
  const col = await coleccion();
  if (version === 0) {
    try {
      await col.insertOne({ _id: id(), version: 1, ...c, historial: [cambio] });
      return true;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return false;
      throw e;
    }
  }
  const r = await col.updateOne({ _id: id(), version }, { $set: { sedes: c.sedes, anteriores: c.anteriores }, $inc: { version: 1 }, $push: { historial: { $each: [cambio], $slice: -MAX_HISTORIAL } } });
  return r.matchedCount === 1;
}
