// Pestaña y filtros de la fase 2, leídos de la URL. Un valor raro se ignora.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";
import { MOTIVOS } from "./regla";

export const VISTAS = ["accesos", "seguimiento", "preguntas", "simulacion", "resultado"] as const;
export type Vista = (typeof VISTAS)[number];
export const NOMBRE_VISTA: Record<Vista, string> = { accesos: "Accesos", seguimiento: "Seguimiento", preguntas: "Preguntas", simulacion: "Simulación", resultado: "Resultado" };

export const AVANCES = ["completo", "prueba", "preguntas", "dos"] as const;
export type EstadoAvance = (typeof AVANCES)[number];
export const ESTADO_AVANCE: Record<EstadoAvance, { nombre: string; varios: string; clase: string }> = {
  completo: { nombre: "Completo", varios: "Completos", clase: "chip c-si" },
  prueba: { nombre: "Falta la prueba", varios: "Falta la prueba", clase: "chip c-alerta" },
  preguntas: { nombre: "Faltan las preguntas", varios: "Faltan las preguntas", clase: "chip c-alerta" },
  dos: { nombre: "Faltan las dos", varios: "Faltan las dos", clase: "chip c-alerta" },
};
export const VALORES = ["por", "si", "no", "sin"] as const;
export type EstadoValor = (typeof VALORES)[number];
export const ESTADO_VALOR: Record<EstadoValor, { nombre: string; varios: string; clase: string }> = {
  por: { nombre: "Sin revisar", varios: "Sin revisar", clase: "chip c-alerta" },
  si: { nombre: "Cumple", varios: "Cumplen", clase: "chip c-si" },
  no: { nombre: "No cumple", varios: "No cumplen", clase: "chip c-mal" },
  sin: { nombre: "Sin responder", varios: "Sin responder", clase: "chip c-no" },
};

const opcional = <T extends z.ZodType>(e: T) => e.optional().catch(undefined);
const Filtros = z.object({
  vista: opcional(z.enum(VISTAS)),
  q: opcional(z.string().trim().min(1).max(80)),
  pais: opcional(z.enum(PAISES)),
  ciudad: opcional(z.string().regex(/^[a-z]{2,3}\|[a-z0-9_-]{1,40}$/)),
  avance: opcional(z.enum(AVANCES)),
  correo: opcional(z.enum(["fallido", "compartido"])),
  valor: opcional(z.enum(VALORES)),
  via: opcional(z.enum(["mano", "archivo"])),
  decision: opcional(z.enum(["si", "no"])),
  motivo: opcional(z.enum(MOTIVOS)),
  mano: opcional(z.enum(["si"])),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type FiltrosFase2 = z.infer<typeof Filtros>;

export function leerFiltrosFase2(parametros: Record<string, string | string[] | undefined>): FiltrosFase2 {
  return Filtros.parse(Object.fromEntries(Object.keys(Filtros.shape).map((k) => [k, Array.isArray(parametros[k]) ? parametros[k][0] : parametros[k]])));
}
export function aQueryFase2(f: Partial<FiltrosFase2>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v && !(k === "pagina" && v === 1)) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}
