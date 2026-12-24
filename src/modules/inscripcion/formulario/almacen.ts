// Lo que se guarda desde «Formulario» del panel (colección `insc_formulario`, un documento por convocatoria): el borrador, todas las
// versiones publicadas y el historial. Cada cambio y su registro se guardan en una sola operación, y `version` evita que dos
// personas se pisen.
// Las versiones publicadas no se modifican: cada inscripción guarda con cuál se respondió, y quien tenía abierta una anterior
// puede terminar con ella. Sin versión vale el formulario del código.
import "server-only";
import { MongoServerError } from "mongodb";
import { entorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { getDb } from "@/shared/db/mongo";
import { leerCiudades } from "../ciudades/almacen";
import { conCiudades, type Catalogo } from "../ciudades/modelo";
import type { DefinicionPais } from "../config/tipos";
import { cargarDefinicion } from "../paises/cargar";
import { aplicarAjustes, type Retiradas } from "./aplicar";
import { Ajustes } from "./modelo";

export const COL_FORMULARIO = "insc_formulario";
export type Version = { n: number; ajustes: Ajustes; retiradas: Retiradas; en: Date; por: string; usuarioId: string; cambios: number };
export type CambioFormulario = { en: Date; por: string; usuarioId: string; cambio: string };
export type DocFormulario = {
  _id: string;
  version: number;
  /** Número del próximo id de pregunta u opción. Solo crece. */
  siguiente: number;
  borrador: Ajustes | null;
  publicadas: Version[];
  historial: CambioFormulario[];
};
const MAX_HISTORIAL = 500;

const coleccion = async () => (await getDb()).collection<DocFormulario>(COL_FORMULARIO);
const id = () => entorno().CONVOCATORIA_ID;
/** Lo dañado se dice, no se tapa: con otro formulario se recibirían respuestas mal. */
const sana = (v: Version): Version => ({ ...v, ajustes: Ajustes.parse(v.ajustes) });

export async function leerFormulario(): Promise<Pick<DocFormulario, "version" | "siguiente" | "borrador" | "publicadas">> {
  const d = await (await coleccion()).findOne({ _id: id() }, { projection: { historial: 0 } });
  if (!d) return { version: 0, siguiente: 1, borrador: null, publicadas: [] };
  return { version: d.version, siguiente: d.siguiente, borrador: d.borrador && Ajustes.parse(d.borrador), publicadas: d.publicadas.map(sana) };
}

/** Guarda si nadie cambió el formulario desde `version` (0: nunca se había guardado). false: conflicto. */
export async function guardarFormulario(version: number, x: Pick<DocFormulario, "siguiente" | "borrador">, cambio: CambioFormulario, publicar?: Version): Promise<boolean> {
  const col = await coleccion();
  if (version === 0) {
    try {
      await col.insertOne({ _id: id(), version: 1, ...x, publicadas: publicar ? [publicar] : [], historial: [cambio] });
      return true;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return false;
      throw e;
    }
  }
  const r = await col.updateOne({ _id: id(), version }, { $set: x, $inc: { version: 1 }, $push: { historial: { $each: [cambio], $slice: -MAX_HISTORIAL }, ...(publicar ? { publicadas: publicar } : {}) } });
  return r.matchedCount === 1;
}

/** Lo último publicado, o null. */
async function ultima(): Promise<Version | null> {
  const d = await (await coleccion()).findOne({ _id: id() }, { projection: { publicadas: { $slice: -1 } } });
  const v = d?.publicadas[0];
  return v ? sana(v) : null;
}

const vistas = new Map<string, Version>();
/** Una versión publicada. Como no cambian, se recuerdan. */
async function versionPublicada(n: number): Promise<Version | null> {
  const clave = `${id()}:${n}`, ya = vistas.get(clave);
  if (ya) return ya;
  const d = await (await coleccion()).findOne({ _id: id() }, { projection: { publicadas: { $elemMatch: { n } } } });
  const v = d?.publicadas?.[0];
  if (!v) return null;
  const buena = sana(v);
  vistas.set(clave, buena);
  return buena;
}

const con = (def: DefinicionPais, v: Version | null, c: Catalogo | null): DefinicionPais => conCiudades(v ? aplicarAjustes(def, v.ajustes, v.n, v.retiradas) : def, c);

/**
 * La definición del país como era en esa versión. Sin número, la del código; si el número no existe, la última publicada.
 * Las ciudades no van por versión: son las de hoy, y las que ya no se ofrecen siguen valiendo para quien las eligió.
 */
export async function definicionEnVersion(def: DefinicionPais, n: number | undefined): Promise<DefinicionPais> {
  const [v, c] = await Promise.all([n ? versionPublicada(n).then(async (x) => x ?? (await ultima())) : null, leerCiudades()]);
  return con(def, v, c);
}

/** ¿Es una sede del país, de hoy o de antes? La base solo se consulta si no está en el código. */
export async function esSede(pais: PaisSlug, sede: string): Promise<boolean> {
  if ((await cargarDefinicion(pais).catch(() => null))?.config.sedes.some((s) => s.id === sede)) return true;
  return Boolean((await leerCiudades())?.sedes.some((s) => s.pais === pais && s.id === sede));
}

/** Para la página del formulario, que se rehace cada 20 segundos. Si la base no responde, igual que `configDePaginas`. */
export async function definicionDePagina(pais: PaisSlug): Promise<DefinicionPais | null> {
  const def = await cargarDefinicion(pais);
  if (!def) return null;
  let v: Version | null, c: Catalogo | null;
  try {
    [v, c] = await Promise.all([ultima(), leerCiudades()]);
  } catch (e) {
    if (process.env.NEXT_PHASE !== "phase-production-build" && process.env.NODE_ENV === "production") throw e;
    console.warn("[formulario] Sin base de datos: la página usa el formulario del código.", e instanceof Error ? e.name : "");
    return def;
  }
  return con(def, v, c);
}

/**
 * Nombres de las sedes que se ofrecen hoy, si ya no son las que trae el código. null: siguen siendo las mismas. Es para las
 * landings, que nombran las ciudades en sus textos.
 */
export async function sedesCambiadas(pais: PaisSlug): Promise<string[] | null> {
  const [base, hoy] = await Promise.all([cargarDefinicion(pais), definicionDePagina(pais)]);
  const nombres = (d: DefinicionPais | null) => (d?.config.sedes ?? []).map((s) => s.nombre), antes = nombres(base), ahora = nombres(hoy);
  return antes.length === ahora.length && antes.every((n) => ahora.includes(n)) ? null : ahora;
}

export async function publicadas(): Promise<Version[]> {
  const d = await (await coleccion()).findOne({ _id: id() }, { projection: { publicadas: 1 } });
  return (d?.publicadas ?? []).map(sana);
}
