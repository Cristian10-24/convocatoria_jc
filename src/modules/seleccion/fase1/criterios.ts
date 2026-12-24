// Criterios de la fase 1 y su evaluación. Funciones puras: con los mismos criterios y respuestas siempre dan lo mismo. Un
// criterio une una pregunta del formulario con una condición: «debe cumplir» (quien no cumple, sale) o «suma puntos» (optativo). Los
// puntos adicionales (género, poblaciones) no van aquí: se suman en la selección final, después de la entrevista (24 dic. 2026).
import { z } from "zod";
import { listaPaises } from "@/shared/config/calendario";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { edad } from "@/shared/validation/fechas";
import { formatoNumero, MAX_CRITERIOS, PREFIERE_NO } from "./config";

/** Pregunta del formulario que sirve como criterio. La arma el módulo de inscripción con las definiciones de cada país. */
export type Pregunta = {
  id: string;
  texto: string;
  tipo: "una" | "varias" | "edad" | "nota";
  /** Países que la hacen. En los demás, nadie la respondió. */
  paises: PaisSlug[];
  /** `paises`: dónde se ofrece esa respuesta. */
  opciones: { id: string; etiqueta: string; paises?: PaisSlug[] }[];
  /** Dato sensible: la respuesta y el motivo de cada persona solo los ve quien tiene ese permiso. No suma puntos: el total lo revelaría. */
  sensible?: boolean;
  /** Escala de cada país (solo «nota»). */
  escala?: Partial<Record<PaisSlug, { min: number; max: number }>>;
};
export type Valor = string | string[] | number | undefined;
export type Respuestas = { id: string; pais: PaisSlug; lugar: string; valores: Record<string, Valor> };

const Condicion = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("opciones"), opciones: z.array(z.string().min(1).max(40)).min(1, "Elige al menos una respuesta.").max(40) }),
  z.object({ tipo: z.enum(["min", "max"]), valor: z.number().positive("Escribe un número mayor que 0.").max(120) }),
  z.object({ tipo: z.literal("proporcion") }),
]);
export const CriterioZ = z.object({
  id: z.string().regex(/^k\d{1,4}$/),
  grupo: z.enum(["debe", "suma"]),
  pregunta: z.string().min(1).max(40),
  nombre: z.string().trim().min(1, "Escribe un nombre corto.").max(60),
  condicion: Condicion,
  puntos: z.number().min(0).max(1000),
  activo: z.boolean(),
});
export type Criterio = z.infer<typeof CriterioZ>;

export const AjustesZ = z.object({
  criterios: z.array(CriterioZ).max(MAX_CRITERIOS),
  /** Puntaje mínimo para pasar. 0: sin mínimo. */
  minimo: z.number().min(0).max(100_000),
  /** Personas que se esperan por ciudad («col|bogota»). Es una referencia: nadie sale por superarla. */
  estimado: z.record(z.string().regex(/^(col|pan|ecu|uy)\|[a-z0-9_-]{1,40}$/), z.number().int().min(1).max(100_000)),
});
export type Ajustes = z.infer<typeof AjustesZ>;
export const AJUSTES_VACIOS: Ajustes = { criterios: [], minimo: 0, estimado: {} };

export type ErrorCriterio = Partial<Record<"pregunta" | "nombre" | "condicion" | "puntos", string>>;
/** Lo que un criterio tiene mal. Vacío: se puede guardar. */
export function erroresCriterio(k: Criterio, preguntas: readonly Pregunta[]): ErrorCriterio {
  const e: ErrorCriterio = {}, q = preguntas.find((x) => x.id === k.pregunta), c = k.condicion;
  if (!q) return { pregunta: "Elige una pregunta." };
  if (!k.nombre.trim()) e.nombre = "Escribe un nombre corto.";
  const deOpciones = q.tipo === "una" || q.tipo === "varias";
  if (deOpciones) {
    if (c.tipo !== "opciones" || !c.opciones.length || !c.opciones.every((o) => q.opciones.some((x) => x.id === o))) e.condicion = "Elige al menos una respuesta.";
  } else if (c.tipo === "proporcion") {
    if (q.tipo !== "nota" || k.grupo !== "suma") e.condicion = "La proporción solo sirve para sumar puntos con la nota.";
  } else if (c.tipo === "opciones" || !(c.valor > 0)) e.condicion = "Escribe un número mayor que 0.";
  else if (q.tipo === "nota" && c.valor > 100) e.condicion = "La nota va de 0 a 100.";
  if (q.sensible && k.grupo === "suma") e.pregunta = "Este dato es sensible: solo puede usarse en «Debe cumplir».";
  if (k.grupo === "suma" ? !(k.puntos > 0) : k.puntos !== 0) e.puntos = "Escribe cuántos puntos suma.";
  return e;
}

export const maximoPosible = (criterios: readonly Criterio[]): number => redondear(criterios.filter((k) => k.activo && k.grupo === "suma").reduce((a, k) => a + k.puntos, 0));
/** Qué le falta al conjunto para guardarse. null: está bien. */
export function errorAjustes(a: Ajustes, preguntas: readonly Pregunta[]): string | null {
  if (new Set(a.criterios.map((k) => k.id)).size !== a.criterios.length) return "Hay dos criterios con el mismo identificador.";
  const malo = a.criterios.find((k) => Object.keys(erroresCriterio(k, preguntas)).length);
  if (malo) return `Revisa el criterio «${malo.nombre}».`;
  return null;
}
/** El mínimo solo cuenta si hay criterios que sumen: si no, nadie podría pasar. */
export const minimoVigente = (a: Pick<Ajustes, "criterios" | "minimo">): number => (maximoPosible(a.criterios) > 0 ? a.minimo : 0);
/** Apagar o borrar un criterio puede dejar el mínimo por encima de lo que se puede sumar. */
export const minimoInalcanzable = (a: Pick<Ajustes, "criterios" | "minimo">): boolean => minimoVigente(a) > maximoPosible(a.criterios);

// ---------- Evaluación ----------

export const redondear = (n: number): number => Math.round(n * 10) / 10;
/** Lleva una nota de la escala del país a una de 0 a 100, para comparar países. */
export function aCien(nota: number, escala: { min: number; max: number }): number {
  return Math.max(0, Math.min(100, Math.round(((nota - escala.min) / (escala.max - escala.min)) * 100)));
}

export type Evaluado = { cumple: boolean; puntos: number; respondio: boolean; texto: string };

/** `inicio`: primer día de la fase. La edad son los años cumplidos ese día. */
export function evaluar(k: Criterio, q: Pregunta | undefined, r: Pick<Respuestas, "pais" | "valores">, inicio: string): Evaluado {
  const v = r.valores[k.pregunta], c = k.condicion;
  const nada = (texto: string): Evaluado => ({ cumple: false, puntos: 0, respondio: false, texto });
  if (!q) return nada("La pregunta ya no existe");
  if (!q.paises.includes(r.pais)) return nada("No se pregunta en este país");
  if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) return nada("No respondió");
  if (q.tipo === "una" || q.tipo === "varias") {
    const lista = Array.isArray(v) ? v : [String(v)];
    const cumple = c.tipo === "opciones" && lista.some((x) => c.opciones.includes(x));
    return { cumple, puntos: cumple ? k.puntos : 0, respondio: true, texto: lista.map((x) => q.opciones.find((o) => o.id === x)?.etiqueta ?? x).join(", ") };
  }
  let n: number, texto: string;
  if (q.tipo === "edad") {
    n = edad(String(v), inicio);
    texto = `${n} años`;
  } else {
    const escala = q.escala?.[r.pais];
    if (typeof v !== "number" || !escala) return nada("No respondió");
    n = aCien(v, escala);
    texto = `${v.toLocaleString("es")} de ${escala.max}. Equivale a ${n} de 100`;
  }
  if (!Number.isFinite(n)) return nada("No respondió");
  if (c.tipo === "proporcion") return { cumple: true, puntos: redondear((k.puntos * n) / 100), respondio: true, texto };
  const cumple = c.tipo === "max" ? n <= c.valor : c.tipo === "min" ? n >= c.valor : false;
  return { cumple, puntos: cumple ? k.puntos : 0, respondio: true, texto };
}

export type Resultado = { pasa: boolean; puntos: number; /** Criterios obligatorios que no cumple. */ fallos: string[]; /** De esos, los que no respondió. */ sinRespuesta: string[]; /** Cumple todo, pero no llega al mínimo. */ corte: boolean; detalle: Record<string, Evaluado> };

export function evaluarPersona(a: Pick<Ajustes, "criterios" | "minimo">, preguntas: ReadonlyMap<string, Pregunta>, r: Respuestas, inicio: string): Resultado {
  const detalle: Record<string, Evaluado> = {}, fallos: string[] = [], sinRespuesta: string[] = [];
  let puntos = 0;
  for (const k of a.criterios) {
    if (!k.activo) continue;
    const e = (detalle[k.id] = evaluar(k, preguntas.get(k.pregunta), r, inicio));
    if (k.grupo === "suma") puntos += e.puntos;
    else if (!e.cumple) {
      fallos.push(k.id);
      if (!e.respondio) sinRespuesta.push(k.id);
    }
  }
  puntos = redondear(puntos);
  const corte = !fallos.length && puntos < minimoVigente(a);
  return { pasa: !fallos.length && !corte, puntos, fallos, sinRespuesta, corte, detalle };
}

// ---------- Textos ----------

const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
export function textoCondicion(k: Pick<Criterio, "condicion">, q: Pregunta | undefined): string {
  const c = k.condicion;
  if (!q) return "La pregunta ya no existe";
  if (c.tipo === "opciones") return `Respondió ${c.opciones.map((o) => `«${q.opciones.find((x) => x.id === o)?.etiqueta ?? o}»`).join(" o ")}`;
  if (c.tipo === "proporcion") return "En proporción a la nota, de 0 a 100";
  const sentido = c.tipo === "max" ? "menos" : "más";
  return q.tipo === "edad" ? `${c.valor} años o ${sentido}` : `Nota de ${c.valor} o ${sentido}, de 0 a 100`;
}
/** `reservados`: criterios que quien mira no puede ver persona por persona. Se dicen todos juntos y sin nombre. */
export function textoMotivo(r: Pick<Resultado, "fallos" | "sinRespuesta" | "corte">, a: Pick<Ajustes, "criterios" | "minimo">, reservados: ReadonlySet<string> = new Set()): string {
  const partes = r.fallos.filter((id) => !reservados.has(id)).map((id) => `${r.sinRespuesta.includes(id) ? "No respondió" : "No cumple"}: ${minuscula(a.criterios.find((k) => k.id === id)?.nombre ?? id)}`);
  if (r.fallos.some((id) => reservados.has(id))) partes.push("No cumple un criterio con datos reservados");
  if (r.corte) partes.push(`No llega a ${formatoNumero.format(a.minimo)} puntos`);
  return partes.join(". ") || "Cumple todo";
}
export function textoQuienesPasan(a: Pick<Ajustes, "criterios" | "minimo">): string {
  const max = maximoPosible(a.criterios);
  if (!max) return "Pasa quien cumple todo. El puntaje es opcional: agrega criterios que sumen puntos si quieres usar un mínimo.";
  return a.minimo ? `Pasa quien cumple todo y tiene ${formatoNumero.format(a.minimo)} puntos o más, de ${formatoNumero.format(max)}.` : "Pasa quien cumple todo, sin puntaje mínimo.";
}
/** Lo que conviene saber antes de guardar un criterio: a quiénes deja por fuera sin que se note. */
export function avisosCriterio(q: Pregunta | undefined, k: Pick<Criterio, "grupo" | "condicion">): string[] {
  if (!q) return [];
  const c = k.condicion, efecto = k.grupo === "suma" ? "sumará estos puntos" : "cumplirá";
  const faltan = PAISES.filter((p) => !q.paises.includes(p)), avisos = faltan.length ? [`Esta pregunta no se hace en ${listaPaises(faltan)}. Allí nadie ${efecto}.`] : [];
  if (c.tipo !== "opciones" || !c.opciones.length) return avisos;
  const sin = q.paises.filter((p) => !q.opciones.some((o) => c.opciones.includes(o.id) && (o.paises ?? q.paises).includes(p)));
  if (sin.length) avisos.push(`Ninguna de las respuestas elegidas existe en ${listaPaises(sin)}. Allí nadie ${efecto}: elige también las de ${sin.length === 1 ? "ese país" : "esos países"}.`);
  if (q.opciones.some((o) => o.id === PREFIERE_NO) && !c.opciones.includes(PREFIERE_NO)) avisos.push("Quien eligió «Prefiero no responder» no cumplirá. Si no quieres que salga por eso, marca también esa respuesta.");
  return avisos;
}
