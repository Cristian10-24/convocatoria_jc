// Filtros de la lista de accesos, leídos de la URL. Un valor raro se ignora.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";
import { ESTADOS_CORREO } from "../fase2/config";
import { ESTADOS } from "./config";

const opcional = <T extends z.ZodType>(e: T) => e.optional().catch(undefined);
const Filtros = z.object({
  q: opcional(z.string().trim().min(1).max(80)),
  acceso: opcional(z.enum(ESTADOS)),
  correo: opcional(z.enum(["compartido"])),
  envio: opcional(z.enum(ESTADOS_CORREO)),
  pais: opcional(z.enum(PAISES)),
  ciudad: opcional(z.string().trim().min(1).max(80)),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type FiltrosAccesos = z.infer<typeof Filtros>;

export function leerFiltrosAccesos(parametros: Record<string, string | string[] | undefined>): FiltrosAccesos {
  return Filtros.parse(Object.fromEntries(Object.keys(Filtros.shape).map((k) => [k, Array.isArray(parametros[k]) ? parametros[k][0] : parametros[k]])));
}

export function aQueryAccesos(f: FiltrosAccesos, cambios: Partial<FiltrosAccesos> = {}): string {
  const todo = { ...f, pagina: 1, ...cambios };
  const p = new URLSearchParams();
  p.set("vista", "accesos");
  for (const [k, v] of Object.entries({ ...todo, pagina: todo.pagina > 1 ? todo.pagina : undefined })) if (v) p.set(k, String(v));
  return `?${p.toString()}`;
}
