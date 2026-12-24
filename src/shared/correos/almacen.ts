// Texto, prueba y envío de cada correo de fase (colección `cor_correos`, un documento por correo). Vive en shared/ porque la
// selección envía los accesos con el mismo texto del panel; solo el módulo `correos` escribe.
import "server-only";
import { MongoServerError, type Db, type Filter, type UpdateFilter } from "mongodb";
import { entorno } from "@/shared/config/env";
import type { Fase } from "@/shared/config/fases";
import { conIndices } from "@/shared/db/mongo";
import { partes, textoInicial, type Clave, type Texto } from "./plantillas";

export const COL_CORREOS_FASE = "cor_correos";
export type TandaHecha = { en: Date; enviados: number; fallidos: number };
export type Envio = {
  /** enviando: lo mueve la página abierta de quien lo empezó. pausado: a mano, o porque fallaron muchos seguidos. */
  estado: "enviando" | "pausado" | "terminado";
  lote: string;
  /** El texto con el que empezó: cambiar la plantilla después no cambia los correos que faltan. */
  texto: Texto;
  quienes: "pendientes" | "fallidos";
  total: number;
  por: string;
  iniciadoEn: Date;
  actividadEn: Date;
  /** Una tanda a la vez, aunque haya dos páginas abiertas. */
  ocupadoHasta?: Date;
  tandas: TandaHecha[];
};
export type DocCorreo = {
  _id: string; convocatoria: string; clave: Clave;
  /** Cambia con cada edición. La prueba vale solo para la versión que se probó. */
  version: number;
  plantilla?: Texto;
  editado?: { por: string; usuarioId: string; en: Date };
  prueba?: { version: number; en: Date; por: string };
  envio?: Envio;
};

const db = conIndices("correos_fase", (d: Db) => d.collection<DocCorreo>(COL_CORREOS_FASE).createIndex({ convocatoria: 1 }));
const coleccion = async () => (await db()).collection<DocCorreo>(COL_CORREOS_FASE);
const idDe = (clave: Clave) => `${entorno().CONVOCATORIA_ID}:${clave}`;

export async function leerDocs(): Promise<Map<Clave, DocCorreo>> {
  const docs = await (await coleccion()).find({ convocatoria: entorno().CONVOCATORIA_ID }).toArray();
  return new Map(docs.map((d) => [d.clave, d]));
}
export const leerDoc = async (clave: Clave): Promise<DocCorreo | null> => (await coleccion()).findOne({ _id: idDe(clave) });

export const textoDe = (d: Pick<DocCorreo, "plantilla"> | null | undefined, clave: Clave, f: Pick<Fase, "id" | "nombre">): Texto => d?.plantilla ?? textoInicial(f, partes(clave).grupo);
/** El texto con el que sale un correo ahora: el del envío en curso, o el de la plantilla. */
export const textoEnUso = (d: DocCorreo | null | undefined, clave: Clave, f: Pick<Fase, "id" | "nombre">): Texto =>
  d?.envio && d.envio.estado !== "terminado" ? d.envio.texto : textoDe(d, clave, f);

/** Cambia el documento solo si sigue como se vio. false: otra persona lo cambió antes. */
export async function cambiarDoc(clave: Clave, version: number, cambio: UpdateFilter<DocCorreo>, y: Filter<DocCorreo> = {}): Promise<boolean> {
  const col = await coleccion(), _id = idDe(clave);
  try {
    // La versión 0 es la del texto inicial: el documento puede no existir todavía.
    if (version === 0) await col.updateOne({ _id }, { $setOnInsert: { convocatoria: entorno().CONVOCATORIA_ID, clave, version: 0 } }, { upsert: true });
  } catch (e) {
    if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
  }
  return (await col.updateOne({ ...y, _id, version }, cambio)).matchedCount === 1;
}

/** Toma el envío para una tanda. null: está en pausa, terminó, es otro envío o hay otra tanda en marcha. */
export async function tomarEnvio(clave: Clave, lote: string, ahora: Date, plazoMs: number): Promise<DocCorreo | null> {
  return (await coleccion()).findOneAndUpdate(
    { _id: idDe(clave), "envio.lote": lote, "envio.estado": "enviando", $or: [{ "envio.ocupadoHasta": { $exists: false } }, { "envio.ocupadoHasta": { $lt: ahora } }] },
    { $set: { "envio.ocupadoHasta": new Date(ahora.getTime() + plazoMs), "envio.actividadEn": ahora } },
    { returnDocument: "after" },
  );
}
/** Suelta el envío y anota la tanda. Si alguien lo pausó mientras tanto, sigue en pausa. */
export async function soltarEnvio(clave: Clave, lote: string, tanda: TandaHecha | null, estado: "enviando" | "pausado" | "terminado"): Promise<void> {
  const col = await coleccion(), mio = { _id: idDe(clave), "envio.lote": lote };
  await col.updateOne(mio, { $set: { "envio.actividadEn": new Date() }, $unset: { "envio.ocupadoHasta": "" }, ...(tanda ? { $push: { "envio.tandas": tanda } } : {}) });
  if (estado !== "enviando") await col.updateOne({ ...mio, ...(estado === "pausado" ? { "envio.estado": "enviando" as const } : {}) }, { $set: { "envio.estado": estado } });
}
/** Pausa o reanuda a mano. false: el envío ya no está así. */
export async function marcarEnvio(clave: Clave, lote: string, de: Envio["estado"], a: Envio["estado"]): Promise<boolean> {
  return (await (await coleccion()).updateOne({ _id: idDe(clave), "envio.lote": lote, "envio.estado": de }, { $set: { "envio.estado": a, "envio.actividadEn": new Date() } })).matchedCount === 1;
}
