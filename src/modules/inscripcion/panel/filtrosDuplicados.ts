// Filtros de «Posibles duplicados», leídos de la URL. Función pura: un valor raro se ignora, y el servidor aplica encima el
// alcance de la persona.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";

/** Del más fuerte al más débil. */
export const MOTIVOS = ["documento", "nombre", "correo", "whatsapp"] as const;
export type Motivo = (typeof MOTIVOS)[number];

const opcional = <T extends z.ZodType>(e: T) => e.optional().catch(undefined);
const Filtros = z.object({
  q: opcional(z.string().trim().min(1).max(80)),
  pais: opcional(z.enum(PAISES)),
  motivo: opcional(z.enum(MOTIVOS)),
  revision: opcional(z.enum(["por_revisar", "revisado"])),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type FiltrosDuplicados = z.infer<typeof Filtros>;

export function leerFiltrosDuplicados(parametros: Record<string, string | string[] | undefined>): FiltrosDuplicados {
  return Filtros.parse(Object.fromEntries(Object.keys(Filtros.shape).map((k) => [k, Array.isArray(parametros[k]) ? parametros[k][0] : parametros[k]])));
}

export function aQueryDuplicados(f: FiltrosDuplicados, pagina = f.pagina): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, pagina: pagina > 1 ? pagina : undefined })) if (v) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}
