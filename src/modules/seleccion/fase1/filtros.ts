// Paso y filtros de la fase 1, leídos de la URL. Un valor raro se ignora.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";

const opcional = <T extends z.ZodType>(e: T) => e.optional().catch(undefined);
const Filtros = z.object({
  paso: z.coerce.number().int().min(1).max(3).catch(1),
  q: opcional(z.string().trim().min(1).max(80)),
  pais: opcional(z.enum(PAISES)),
  ciudad: opcional(z.string().regex(/^[a-z]{2,3}\|[a-z0-9_-]{1,40}$/)),
  decision: opcional(z.enum(["si", "no"])),
  motivo: opcional(z.string().regex(/^(k\d{1,4}|corte)$/)),
  mano: opcional(z.enum(["si"])),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type FiltrosFase1 = z.infer<typeof Filtros>;

export function leerFiltrosFase1(parametros: Record<string, string | string[] | undefined>): FiltrosFase1 {
  return Filtros.parse(Object.fromEntries(Object.keys(Filtros.shape).map((k) => [k, Array.isArray(parametros[k]) ? parametros[k][0] : parametros[k]])));
}
export function aQueryFase1(f: Partial<FiltrosFase1>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v && !((k === "pagina" || k === "paso") && v === 1)) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}
