// Quién pasa la fase 2. Funciones puras: las usan la simulación y las pantallas.
import { z } from "zod";

export const Regla = z.object({
  /** De 0 a 100. Con 0 basta haber hecho la prueba. */
  minimo: z.number().int().min(0).max(100),
  /** Quien tenga «No cumple» no pasa, y no se confirma con respuestas sin revisar de quienes cumplen lo demás. */
  cumplir: z.boolean(),
  /** Otro mínimo para algunas ciudades, por lugar («col|cali»). */
  ciudades: z.record(z.string().max(60), z.number().int().min(0).max(100)),
}).strict();
export type Regla = z.infer<typeof Regla>;
export const Estimado = z.record(z.string().max(60), z.number().int().min(0).max(99_999));

export const MOTIVOS = ["prueba", "preguntas", "minimo", "nota", "sin_revisar"] as const;
export type Motivo = (typeof MOTIVOS)[number];
export const NOMBRE_MOTIVO: Record<Motivo, { nombre: string; que: string }> = {
  prueba: { nombre: "No hizo la prueba", que: "Sin resultado importado" },
  preguntas: { nombre: "No respondió las preguntas", que: "No envió las dos respuestas" },
  minimo: { nombre: "No llega al puntaje mínimo", que: "Hizo la prueba, con menos puntos" },
  nota: { nombre: "Las respuestas no cumplen", que: "Tienen «No cumple»" },
  sin_revisar: { nombre: "Respuestas sin revisar", que: "Nadie ha dicho si cumplen" },
};

export type Datos = { lugar: string; puntos: number | null; respondio: boolean; cumple: boolean | null };
export const minimoDe = (r: Regla, lugar: string): number => r.ciudades[lugar] ?? r.minimo;

export function evaluar(r: Regla, d: Datos): { completa: boolean; motivos: Motivo[]; pasa: boolean } {
  const motivos: Motivo[] = [];
  if (d.puntos === null) motivos.push("prueba");
  if (!d.respondio) motivos.push("preguntas");
  if (d.puntos !== null && d.puntos < minimoDe(r, d.lugar)) motivos.push("minimo");
  if (d.respondio && r.cumplir && d.cumple !== true) motivos.push(d.cumple === null ? "sin_revisar" : "nota");
  return { completa: d.puntos !== null && d.respondio, motivos, pasa: motivos.length === 0 };
}

const puntos = (n: number) => `${n} ${n === 1 ? "punto" : "puntos"}`;
export function textoRegla(r: Regla): string {
  const partes = ["completó la prueba y las preguntas", ...(r.minimo ? [`sacó ${puntos(r.minimo)} o más en la prueba`] : []), ...(r.cumplir ? ["cumple en las preguntas"] : [])];
  return `Pasa quien ${partes.join(", ").replace(/, ([^,]*)$/, " y $1")}.`;
}
export function textoCiudades(r: Regla, lugares: readonly { id: string; nombre: string }[]): string {
  const otras = lugares.flatMap((l) => (r.ciudades[l.id] === undefined || r.ciudades[l.id] === r.minimo ? [] : [`${l.nombre}, ${puntos(r.ciudades[l.id]!)}`]));
  return otras.length ? `Con otro mínimo: ${otras.join("; ")}.` : "El mismo mínimo en todas las ciudades.";
}
export const textoMotivos = (motivos: readonly Motivo[], minimo: number): string =>
  motivos.length ? `${motivos.map((m) => (m === "minimo" ? `No llega a ${puntos(minimo)} en la prueba` : NOMBRE_MOTIVO[m].nombre)).join(". ")}.` : "Cumple todo.";
