// Estado y fechas de cada país guardados desde el panel (colección `conv_paises`, un documento por convocatoria y país).
// Vive en shared/ porque lo leen las landings y la inscripción; solo el módulo `paises` escribe.
// - El historial va dentro del mismo documento: el cambio y su registro se guardan en una sola operación.
// - `version` evita que dos personas se pisen: solo guarda quien parte de la última.
// - Un país sin documento sigue con CONVOCATORIA_CONFIG, y un documento dañado deja solo a ese país en "muy pronto".
import "server-only";
import { MongoServerError } from "mongodb";
import { Programacion } from "@/shared/config/calendario";
import { leerConfigEntorno, type Configuracion } from "@/shared/config/convocatoria";
import { entorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { getDb } from "@/shared/db/mongo";

export const COL_PAISES = "conv_paises";

export type CambioPais = { en: Date; por: string; usuarioId: string; antes: Programacion; despues: Programacion };
export type DocPais = { _id: string; convocatoria: string; pais: PaisSlug; version: number; programacion: Programacion; historial: CambioPais[] };

const idDe = (pais: PaisSlug) => `${entorno().CONVOCATORIA_ID}:${pais}`;
const coleccion = async () => (await getDb()).collection<DocPais>(COL_PAISES);
const ids = () => PAISES.map(idDe);

function unir(docs: Pick<DocPais, "pais" | "programacion">[]): Configuracion {
  const config: Configuracion = { ...leerConfigEntorno() };
  for (const d of docs) {
    const r = Programacion.safeParse(d.programacion);
    if (!r.success) console.error(`[convocatoria] Lo guardado para "${d.pais}" no es válido; ese país queda en "muy pronto".`);
    config[d.pais] = { ...config[d.pais], programacion: r.success ? r.data : { modo: "pronto" } };
  }
  return config;
}

/** Configuración real de este momento, sin caché: con ella decide el servidor en cada envío. Falla si la base no responde. */
export async function configVigente(): Promise<Configuracion> {
  const docs = await (await coleccion()).find({ _id: { $in: ids() } }, { projection: { pais: 1, programacion: 1 } }).toArray();
  return unir(docs);
}

/**
 * Para las páginas públicas, que son estáticas y se rehacen cada 20 segundos. Si la base no responde:
 * - al construir la app no hay página anterior: se usa CONVOCATORIA_CONFIG;
 * - en producción se deja fallar a propósito: Next conserva y sigue mostrando la última página buena.
 */
export async function configDePaginas(): Promise<Configuracion> {
  try {
    return await configVigente();
  } catch (e) {
    if (process.env.NEXT_PHASE !== "phase-production-build" && process.env.NODE_ENV === "production") throw e;
    console.warn("[convocatoria] Sin base de datos: las páginas usan CONVOCATORIA_CONFIG.", e instanceof Error ? e.name : "");
    return leerConfigEntorno();
  }
}

/** Documentos completos, con historial (panel). */
export async function documentosPaises(): Promise<{ docs: DocPais[]; config: Configuracion }> {
  const docs = await (await coleccion()).find({ _id: { $in: ids() } }).toArray();
  return { docs, config: unir(docs) };
}

/** Guarda si nadie cambió el país desde `version` (0 = nunca se había guardado). false = conflicto. */
export async function guardarPais(pais: PaisSlug, version: number, programacion: Programacion, cambio: CambioPais): Promise<boolean> {
  const col = await coleccion();
  if (version === 0) {
    try {
      await col.insertOne({ _id: idDe(pais), convocatoria: entorno().CONVOCATORIA_ID, pais, version: 1, programacion, historial: [cambio] });
      return true;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return false;
      throw e;
    }
  }
  const r = await col.updateOne({ _id: idDe(pais), version }, { $set: { programacion }, $inc: { version: 1 }, $push: { historial: cambio } });
  return r.matchedCount === 1;
}
