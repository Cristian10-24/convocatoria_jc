// Lo que la selección lee de las inscripciones: solo los campos que usa.
import "server-only";
import { ObjectId } from "mongodb";
import { entorno } from "@/shared/config/env";
import { listaPaises } from "@/shared/config/calendario";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import type { IdCampo } from "../config/preguntas";
import { txt } from "../config/textos";
import { leerFormularios } from "../formulario/leer";
import { DEL_CODIGO, type Formularios } from "../formulario/versiones";
import { opcionesAceptadas } from "../opciones";
import { coleccion } from "../repository";
import { todasLasSedes } from "../schema";
import { filtroBase } from "./consultas";
import { leerDecisiones } from "./decisiones";
import { leerFiltros } from "./filtros";
import { esSensible, etiquetaOpcion, etiquetaPregunta, nombreTipoDocumento, valorCampo } from "./presentacion";

export async function personasPorIds(ids: string[]) {
  if (!ids.length) return [];
  const lugares = await leerLugares();
  const docs = await (await coleccion())
    .find(
      { _id: { $in: ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id)) }, convocatoria: entorno().CONVOCATORIA_ID },
      { projection: { radicado: 1, nombres: 1, apellidos: 1, correo: 1, pais: 1, sede: 1, tipoDocumento: 1, documento: 1, fechaNacimiento: 1, whatsapp: 1 } },
    )
    .toArray();
  return docs.map((d) => ({
    id: d._id.toHexString(), radicado: d.radicado, nombres: d.nombres, apellidos: d.apellidos, correo: d.correo, pais: d.pais, ciudad: lugares.nombre(lugares.de(d.pais, d.sede))!, lugar: lugares.de(d.pais, d.sede),
    tipoDocumento: nombreTipoDocumento(d.pais, d.tipoDocumento), documento: d.documento, fechaNacimiento: d.fechaNacimiento, whatsapp: d.whatsapp,
  }));
}

/** Grado e institución, para organizar las entrevistas. */
export async function estudiosPorIds(ids: string[]): Promise<Map<string, { grado: string; egresado: boolean; institucion: string }>> {
  if (!ids.length) return new Map();
  const [docs, formularios] = await Promise.all([
    (await coleccion()).find({ _id: { $in: ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id)) }, convocatoria: entorno().CONVOCATORIA_ID }, { projection: { pais: 1, grado: 1, institucion: 1 } }).toArray(), leerFormularios(),
  ]);
  return new Map(docs.map((d) => {
    const egresado = d.grado === "egresado";
    return [d._id.toHexString(), { egresado, grado: egresado ? "Bachiller" : etiquetaOpcion("grado", d.grado, d.pais, formularios).replace(/ de (bachillerato|liceo)$/, ""), institucion: d.institucion ?? "" }];
  }));
}

export type Acudiente = { nombre: string; apellidos: string; correo: string; telefono: string; relacion: string };
/** El acudiente de quienes lo registraron al inscribirse. `nombre`: solo los nombres. */
export async function acudientesPorIds(ids: string[]): Promise<Map<string, Acudiente>> {
  if (!ids.length) return new Map();
  const [docs, formularios] = await Promise.all([
    (await coleccion()).find({ _id: { $in: ids.map((id) => new ObjectId(id)) }, convocatoria: entorno().CONVOCATORIA_ID, acudiente: { $exists: true } }, { projection: { pais: 1, acudiente: 1 } }).toArray(), leerFormularios(),
  ]);
  return new Map(docs.flatMap(({ _id, pais, acudiente: a }) => (a ? [[_id.toHexString(), { nombre: a.nombres, apellidos: a.apellidos, correo: a.correo, telefono: a.telefono, relacion: a.relacionOtra || etiquetaOpcion("acudienteRelacion", a.relacion, pais, formularios) }] as const] : [])));
}

export async function radicadosExistentes(radicados: string[]): Promise<Set<string>> {
  if (!radicados.length) return new Set();
  const docs = await (await coleccion()).find({ convocatoria: entorno().CONVOCATORIA_ID, radicado: { $in: radicados } }, { projection: { _id: 0, radicado: 1 } }).toArray();
  return new Set(docs.map((d) => d.radicado));
}

// ---------- Fase 1 ----------

/**
 * Preguntas que sirven como criterio. De los datos sociodemográficos solo están los ingresos (Fundación, 24 dic. 2026): género y
 * poblaciones cuentan después, en la selección final. Quedan fuera «conocimiento» (la pregunta promete que no descarta) y las que solo ve una parte de la gente.
 */
const CRITERIOS = {
  internet: "una", fechaNacimiento: "edad", promedio: "nota", grado: "una", horas: "una", computadora: "una", autonomia: "una",
  ocupacion: "varias", emprendimiento: "una", otrasPostulaciones: "una", aplicoAntes: "una", ingles: "una", ingresos: "una",
} as const satisfies Partial<Record<IdCampo, "una" | "varias" | "edad" | "nota">>;

/** Respuestas de una pregunta en varios países. La misma opción puede llamarse distinto en cada país, o existir solo en algunos: se dice en la etiqueta. */
function opcionesEntre(def: Formularios["actual"], paises: PaisSlug[], id: string) {
  const opciones = new Map<string, { etiquetas: Set<string>; paises: PaisSlug[] }>();
  for (const p of paises) for (const o of opcionesAceptadas(def(p), id)) {
    const x = opciones.get(o.id) ?? { etiquetas: new Set<string>(), paises: [] };
    x.etiquetas.add(txt(o.etiqueta, "tu").replace(/\.$/, ""));
    x.paises.push(p);
    opciones.set(o.id, x);
  }
  return [...opciones].map(([valor, x]) => ({ id: valor, etiqueta: `${[...x.etiquetas].join(" / ")}${x.paises.length < paises.length ? ` (${listaPaises(x.paises)})` : ""}`, paises: x.paises }));
}

export function preguntasDeCriterios(formularios: Formularios = DEL_CODIGO) {
  const def = formularios.actual;
  return Object.entries(CRITERIOS).map(([id, tipo]) => {
    const paises = PAISES.filter((p) => def(p).pasos.some((paso) => (paso.id !== "sociodemograficos" || id === "ingresos") && paso.campos.includes(id)));
    return {
      id, tipo, paises, texto: etiquetaPregunta(id as IdCampo), opciones: tipo === "una" || tipo === "varias" ? opcionesEntre(def, paises, id) : [],
      ...(esSensible(id as IdCampo) ? { sensible: true } : {}),
      ...(tipo === "nota" ? { escala: Object.fromEntries(paises.map((p) => [p, def(p).config.escalaNotas])) } : {}),
    };
  }).filter((q) => q.paises.length);
}

// ---------- Selección final ----------

const SOLO_PUNTOS = ["genero", "poblaciones"] as const satisfies readonly IdCampo[];
/** Las de los criterios con respuestas para elegir, más género y poblaciones, que aquí solo dan puntos adicionales. */
export function preguntasDeFinal(formularios: Formularios = DEL_CODIGO) {
  const def = formularios.actual;
  return [
    ...preguntasDeCriterios(formularios).filter((q) => q.opciones.length).map((q) => ({ id: q.id, texto: q.texto, paises: q.paises, opciones: q.opciones, sensible: Boolean(q.sensible), criterio: true })),
    ...SOLO_PUNTOS.map((id) => { const paises = PAISES.filter((p) => def(p).pasos.some((paso) => paso.campos.includes(id))); return { id: id as string, texto: etiquetaPregunta(id), paises, opciones: opcionesEntre(def, paises, id), sensible: true, criterio: false }; }).filter((q) => q.paises.length),
  ];
}
/** Nota académica de 0 a 100, según la escala de su país, y las respuestas que usa la selección final. */
export async function respuestasDeFinal(ids: string[]): Promise<Map<string, { nota: number | null; fechaNacimiento: string; valores: Record<string, string | string[] | undefined> }>> {
  if (!ids.length) return new Map();
  const formularios = await leerFormularios(), campos = [...new Set([...preguntasDeFinal(formularios).map((q) => q.id), "grado"])];
  const docs = await (await coleccion())
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) }, convocatoria: entorno().CONVOCATORIA_ID }, { projection: { pais: 1, promedio: 1, fechaNacimiento: 1, ...Object.fromEntries(campos.map((c) => [c, 1])) }, batchSize: 5000 })
    .toArray();
  return new Map(docs.map((d) => {
    const crudo = d as unknown as Record<string, unknown>, { min, max } = formularios.actual(d.pais).config.escalaNotas, n = crudo.promedio;
    return [d._id.toHexString(), {
      fechaNacimiento: d.fechaNacimiento,
      nota: typeof n === "number" ? Math.max(0, Math.min(100, Math.round(((n - min) / (max - min)) * 100))) : null,
      valores: Object.fromEntries(campos.map((c) => { const v = crudo[c]; return [c, typeof v === "boolean" ? (v ? "si" : "no") : typeof v === "string" || Array.isArray(v) ? (v as string | string[]) : undefined]; })),
    }];
  }));
}

const SIN_SEDE = "otra";
export type Lugares = {
  /** Ciudades sede de todos los países, en el orden en que se muestran. También las que ya no se ofrecen: conservan a su gente. */
  lista: { id: string; pais: PaisSlug; nombre: string }[];
  /** Sede en la que participa, con el país: «col|bogota». Una ciudad escrita a mano no tiene sede. */
  de(pais: PaisSlug, sede: string): string;
  nombre(id: string): string | undefined;
};
export function armarLugares(formularios: Formularios): Lugares {
  const lista = PAISES.flatMap((pais) => [
    ...todasLasSedes(formularios.actual(pais)).map((s) => ({ id: `${pais}|${s.id}`, pais, nombre: s.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    { id: `${pais}|${SIN_SEDE}`, pais, nombre: "Otra ciudad" },
  ]);
  const nombres = new Map(lista.map((l) => [l.id, l.nombre]));
  return { lista, de: (pais, sede) => (nombres.has(`${pais}|${sede}`) ? `${pais}|${sede}` : `${pais}|${SIN_SEDE}`), nombre: (id) => nombres.get(id) };
}
export const leerLugares = async (): Promise<Lugares> => armarLugares(await leerFormularios());

export async function respuestasParaCriterios(campos: string[]) {
  const pedidos = campos.filter((c) => c in CRITERIOS);
  const lugares = await leerLugares();
  const docs = await (await coleccion())
    .find({ convocatoria: entorno().CONVOCATORIA_ID }, { projection: { pais: 1, sede: 1, ...Object.fromEntries(pedidos.map((c) => [c, 1])) }, batchSize: 5000 })
    .toArray();
  return docs.map((d) => ({
    id: d._id.toHexString(), pais: d.pais, lugar: lugares.de(d.pais, d.sede),
    valores: Object.fromEntries(pedidos.map((c) => {
      const v = (d as unknown as Record<string, unknown>)[c];
      return [c, typeof v === "boolean" ? (v ? "si" : "no") : (v ?? undefined)] as [string, string | string[] | number | undefined];
    })),
  }));
}

export async function estadoInscripciones() {
  const filtro = { convocatoria: entorno().CONVOCATORIA_ID };
  const [grupos, decisiones] = await Promise.all([
    (await coleccion()).aggregate<{ _id: PaisSlug; n: number; ultima: ObjectId }>([{ $match: filtro }, { $group: { _id: "$pais", n: { $sum: 1 }, ultima: { $max: "$_id" } } }, { $sort: { _id: 1 } }]).toArray(),
    leerDecisiones(),
  ]);
  const huella = JSON.stringify([grupos.map((g) => [g._id, g.n, g.ultima.toHexString()]), decisiones.at(-1)?._id.toHexString() ?? "", decisiones.length]);
  return { huella, porPais: Object.fromEntries(grupos.map((g) => [g._id, g.n])) as Partial<Record<PaisSlug, number>> };
}

/** Inscripciones por ciudad sede («col|bogota»), solo de esos países. */
export async function inscritosPorLugar(paises: readonly PaisSlug[]): Promise<Record<string, number>> {
  const grupos = await (await coleccion())
    .aggregate<{ _id: { pais: PaisSlug; sede: string }; n: number }>([{ $match: { convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: [...paises] } } }, { $group: { _id: { pais: "$pais", sede: "$sede" }, n: { $sum: 1 } } }])
    .toArray();
  const r: Record<string, number> = {}, lugares = await leerLugares();
  for (const g of grupos) { const l = lugares.de(g._id.pais, g._id.sede); r[l] = (r[l] ?? 0) + g.n; }
  return r;
}

export async function idsQueCoinciden(texto: string): Promise<Set<string>> {
  const filtro = filtroBase({ paises: [...PAISES], verSensibles: false }, leerFiltros({ q: texto }));
  const docs = await (await coleccion()).find(filtro, { projection: { _id: 1 } }).toArray();
  return new Set(docs.map((d) => d._id.toHexString()));
}

export async function datosReservados(id: string) {
  const d = ObjectId.isValid(id) ? await (await coleccion()).findOne({ _id: new ObjectId(id), convocatoria: entorno().CONVOCATORIA_ID }) : null;
  if (!d) return [];
  const formularios = await leerFormularios();
  return (["genero", "poblaciones"] as const).map((c) => ({ nombre: etiquetaPregunta(c), valor: valorCampo(d, c, undefined, formularios) || "No respondió" }));
}
