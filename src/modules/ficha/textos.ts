// Textos que dependen de en qué va la persona. Funciones puras.
import type { Chip, Fuera, Paso } from "./tipos";

/** "la fase 2", "la fase «Selección final»" */
const laFase = (nombre: string): string => (/^fase \d+$/i.test(nombre) ? `la ${nombre.toLowerCase()}` : `la fase «${nombre}»`);

/** `actual`: el último paso al que llegó, sin contar la inscripción. */
export function chipDe(actual: Paso | null, fuera: Fuera | null): Chip {
  if (fuera) return { texto: `No pasó ${fuera.fase}`, clase: "chip c-mal" };
  if (!actual) return { texto: "Inscripción enviada", clase: "chip c-info" };
  if (actual.resultado === "Contrato firmado") return { texto: actual.resultado, clase: "chip c-si" };
  if (actual.estado === "ok") return { texto: `Pasó ${laFase(actual.nombre)}`, clase: "chip c-si" };
  return { texto: `En ${laFase(actual.nombre)}`, clase: actual.estado === "espera" ? "chip c-alerta" : "chip c-info" };
}
/** Con un solo punto final, lo traiga o no. */
export const frase = (t: string): string => `${t.replace(/\.$/, "")}.`;

export const iniciales = (nombre: string): string => nombre.trim().split(/\s+/).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("");
