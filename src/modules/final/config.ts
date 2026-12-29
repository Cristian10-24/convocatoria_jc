// Selección final: fórmula, cupos y textos. Funciones puras: las usan el servidor y el panel.
// Hay una fórmula general y cada ciudad la hereda o tiene la suya. Los puntos adicionales solo cuentan aquí, después de la
// entrevista (Fundación, 24 dic. 2026).
import { z } from "zod";
import type { PaisSlug } from "@/shared/config/paises";

export const RUTA = "/admin/seleccion/final";
export const MIN_MOTIVO = 10, MAX_EXTRAS = 4, MAX_PUNTOS = 12, MAX_CUPOS = 2000;

const Entero = z.number().int("Escribe números enteros.").min(0), Nombre = z.string().trim().min(1, "Escribe un nombre corto.").max(60, "Escribe un nombre de máximo 60 letras."), Id = z.string().regex(/^[a-z][a-z0-9]{0,11}$/), Clave = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
export const BASICOS = ["nota", "pru", "ent"] as const;
export type Basico = (typeof BASICOS)[number];
export const Pesos = z.object({ nota: Entero.max(100), pru: Entero.max(100), ent: Entero.max(100) }).strict();
/** Una pregunta del formulario que entra en el puntaje. Cada respuesta vale de 0 a 100; quien no respondió recibe 0. */
export const Extra = z.object({
  id: Id, pregunta: Clave, nombre: Nombre, peso: Entero.min(1, "Escribe el porcentaje.").max(100),
  valores: z.record(Clave, Entero.max(100, "Cada respuesta vale de 0 a 100.")).refine((v) => Object.values(v).some((n) => n > 0), "Al menos una respuesta debe valer más de 0."),
}).strict();
export type Extra = z.infer<typeof Extra>;
export const Punto = z.object({
  id: Id, nombre: Nombre, pregunta: Clave, respuestas: z.array(Clave).min(1, "Elige al menos una respuesta.").max(40),
  /** null: por definir. */
  puntos: z.number().min(0).max(100, "Escribe máximo 100 puntos.").multipleOf(0.1, "Usa máximo un decimal.").nullable(), activo: z.boolean(),
}).strict().refine((p) => !p.activo || (p.puntos ?? 0) > 0, { path: ["puntos"], message: "Escribe cuántos puntos suma, o apágalo." });
export type Punto = z.infer<typeof Punto>;
export const Reglas = z.object({
  /** Nota mínima de entrevista, de 1 a 5. 0: sin mínimo. */
  minimo: z.number().min(0).max(5, "La nota va de 1 a 5.").refine((n) => n === 0 || n >= 1, "La nota va de 1 a 5."),
  /** Máximo de puntos adicionales por persona. */
  maximo: Entero.max(100, "Escribe máximo 100 puntos."), empate: z.enum(["ent", "pru"]),
}).strict();
export type Reglas = z.infer<typeof Reglas>;
const unicos = (l: { id: string }[]) => new Set(l.map((x) => x.id)).size === l.length;
export const sumaPesos = (f: { pesos: z.infer<typeof Pesos>; extras: readonly { peso: number }[] }): number => f.pesos.nota + f.pesos.pru + f.pesos.ent + f.extras.reduce((t, x) => t + x.peso, 0);
export const Porcentajes = z.object({ pesos: Pesos, extras: z.array(Extra).max(MAX_EXTRAS).refine(unicos, "Hay dos criterios con el mismo identificador.").refine((l) => new Set(l.map((x) => x.pregunta)).size === l.length, "Cada pregunta puede usarse una sola vez.") }).strict()
  .refine((f) => sumaPesos(f) === 100, "Los porcentajes deben sumar 100 %.");
export const Puntos = z.array(Punto).max(MAX_PUNTOS).refine(unicos, "Hay dos grupos con el mismo identificador.");
export type Formula = z.infer<typeof Porcentajes> & { puntos: Punto[]; reglas: Reglas };

/** Con la que empieza. Solo está decidido lo de las mujeres: los demás puntos los define la Fundación. */
export const FORMULA_INICIAL: Formula = {
  pesos: { nota: 10, pru: 40, ent: 50 }, extras: [], reglas: { minimo: 3.7, maximo: 10, empate: "ent" },
  puntos: [
    { id: "muj", nombre: "Mujer", pregunta: "genero", respuestas: ["femenino"], puntos: 5, activo: true },
    { id: "emp", nombre: "Emprendimiento", pregunta: "emprendimiento", respuestas: ["si"], puntos: null, activo: false },
    { id: "dis", nombre: "Discapacidad", pregunta: "poblaciones", respuestas: ["discapacidad"], puntos: null, activo: false },
    { id: "etn", nombre: "Grupo étnico", pregunta: "poblaciones", respuestas: ["indigena", "afro"], puntos: null, activo: false },
  ],
};

/** Los mínimos que puede pedir una ciudad. */
export const METAS = ["muj", "nb", "col", "bac"] as const;
export type Meta = (typeof METAS)[number];
export const NOMBRE_META: Record<Meta, { nombre: string; varios: string; uno: string }> = {
  muj: { nombre: "Mujeres", varios: "mujeres", uno: "mujer" }, nb: { nombre: "Personas no binarias", varios: "personas no binarias", uno: "persona no binaria" },
  col: { nombre: "Estudiantes de colegio", varios: "estudiantes de colegio", uno: "estudiante de colegio" }, bac: { nombre: "Bachilleres", varios: "bachilleres", uno: "bachiller" },
};
const N = Entero.max(MAX_CUPOS, `Escribe máximo ${MAX_CUPOS}.`);
export const Cupos = z.object({ q: N.min(1, "Escribe cuántos cupos tiene."), muj: N, nb: N, col: N, bac: N }).strict();
export type Cupos = z.infer<typeof Cupos>;
/** Los mínimos que no caben en los cupos. */
export function errorCupos(c: Cupos): string {
  const l: string[] = [];
  if (c.col + c.bac > c.q) l.push(`Colegio y bachilleres suman ${c.col + c.bac} y hay ${cuantas(c.q, "cupo", "cupos")}.`);
  if (c.muj + c.nb > c.q) l.push(`Mujeres y personas no binarias suman ${c.muj + c.nb} y hay ${cuantas(c.q, "cupo", "cupos")}.`);
  return l.join(" ");
}

/** Pregunta del formulario que se puede usar aquí. */
export type Pregunta = {
  id: string; texto: string; paises: PaisSlug[]; opciones: { id: string; etiqueta: string; paises: PaisSlug[] }[];
  /** Solo Administración y Dirección ven la respuesta de cada persona. */
  sensible: boolean;
  /** Género y poblaciones solo dan puntos adicionales. */
  criterio: boolean;
};
/** Lo que está mal en una fórmula según las preguntas de hoy. `paises`: donde se usa. */
export function errorFormula(f: Pick<Formula, "extras" | "puntos">, preguntas: readonly Pregunta[], paises: readonly PaisSlug[]): string | null {
  for (const x of f.extras) {
    const q = preguntas.find((p) => p.id === x.pregunta && p.criterio);
    if (!q) return `«${x.nombre}» usa una pregunta que ya no existe.`;
    if (paises.some((p) => !q.paises.includes(p))) return `La pregunta de «${x.nombre}» no se hace en todos los países que usan esta fórmula.`;
    if (Object.keys(x.valores).some((o) => !q.opciones.some((y) => y.id === o))) return `«${x.nombre}» tiene una respuesta que ya no existe.`;
  }
  for (const x of f.puntos) {
    const q = preguntas.find((p) => p.id === x.pregunta);
    if (!q) return `«${x.nombre}» usa una pregunta que ya no existe.`;
    if (!x.respuestas.some((o) => q.opciones.some((y) => y.id === o))) return `«${x.nombre}» usa respuestas que ya no existen.`;
  }
  return null;
}
/** Las respuestas de una pregunta en esos países. */
export const opcionesEn = (q: Pregunta, paises: readonly PaisSlug[]) => q.opciones.filter((o) => o.paises.some((p) => paises.includes(p)));

export type Lugar = { id: string; pais: PaisSlug; nombre: string };

// ---------- Textos ----------
const numero = new Intl.NumberFormat("es", { useGrouping: "always", maximumFractionDigits: 1 });
export const cifra = (n: number): string => numero.format(n);
export const cuantas = (n: number, uno: string, varios: string): string => `${cifra(n)} ${n === 1 ? uno : varios}`;
export const enumerar = (l: readonly string[]): string => l.join(", ").replace(/, ([^,]*)$/, " y $1");
export const NOMBRE_BASICO: Record<Basico, { nombre: string; detalle: string }> = {
  nota: { nombre: "Nota académica", detalle: "De 0 a 100, según la escala de cada país" }, pru: { nombre: "Prueba", detalle: "Puntaje de la fase 2, de 0 a 100" }, ent: { nombre: "Entrevista", detalle: "Notas de los jurados, llevadas a 100" },
};
export type Criterio = { id: string; nombre: string; detalle: string; peso: number };
export const criteriosDe = (f: Pick<Formula, "pesos" | "extras">): Criterio[] => [...BASICOS.map((id) => ({ id, ...NOMBRE_BASICO[id], peso: f.pesos[id] })), ...f.extras.map((x) => ({ id: x.id, nombre: x.nombre, detalle: "Según la respuesta en el formulario, de 0 a 100", peso: x.peso }))];
export const textoCriterios = (f: Pick<Formula, "pesos" | "extras">): string => criteriosDe(f).filter((c) => c.peso).map((c, i) => `${i ? c.nombre.charAt(0).toLowerCase() + c.nombre.slice(1) : c.nombre} ${c.peso} %`).join(", ");
export const vigentes = (f: Pick<Formula, "puntos">): Punto[] => f.puntos.filter((p) => p.activo && p.puntos);
export const textoPuntos = (f: Pick<Formula, "puntos">): string => vigentes(f).map((p) => `${p.nombre} +${cifra(p.puntos!)}`).join(", ") || "Ninguno";
export const quienes = (p: Pick<Punto, "pregunta" | "respuestas">, preguntas: readonly Pregunta[]): string => {
  const q = preguntas.find((x) => x.id === p.pregunta), l = p.respuestas.flatMap((r) => q?.opciones.find((o) => o.id === r)?.etiqueta ?? []);
  return l.length ? `Respondió ${l.map((t) => `«${t}»`).join(" o ")}` : "La pregunta ya no existe";
};
export const NOMBRE_EMPATE: Record<Reglas["empate"], string> = { ent: "Primero la entrevista, luego la prueba", pru: "Primero la prueba, luego la entrevista" };
/**
 * Sus datos reservados influyen en el puntaje. A quien no puede verlos no se le muestra el total: con las demás notas a la
 * vista, la resta los revelaría. El género no entra en esta regla porque los mínimos ya se muestran a todo el equipo.
 */
export const totalReservado = (f: Pick<Formula, "extras" | "puntos">, preguntas: readonly Pregunta[]): boolean =>
  [...f.extras.map((x) => x.pregunta), ...vigentes(f).map((x) => x.pregunta)].some((id) => id !== "genero" && (preguntas.find((q) => q.id === id)?.sensible ?? true));
