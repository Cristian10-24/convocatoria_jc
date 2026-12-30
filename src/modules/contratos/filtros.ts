// Lo que va en la dirección de los contratos. Un valor raro se ignora.
import { ESTADOS, type Estado } from "./config";

export type Filtros = { ciudad?: string; tab: "con" | "esp"; q?: string; estado?: Estado; seguimiento?: "si" | "no"; firma?: "per" | "acu"; estudios?: "col" | "bac"; edad?: "men" | "may"; cupo?: "si" | "no"; pagina: number };
export function leerFiltros(p: Record<string, string | string[] | undefined>): Filtros {
  const de = (k: string) => { const v = p[k]; return typeof v === "string" && v ? v.slice(0, 80) : undefined; }, n = Number(de("pagina"));
  const uno = <T extends string>(k: string, l: readonly T[]): T | undefined => l.find((x) => x === de(k));
  return {
    ciudad: /^[a-z]{2,3}\|[a-z0-9_-]{1,40}$/.test(de("ciudad") ?? "") ? de("ciudad") : undefined, tab: uno("tab", ["con", "esp"]) ?? "con", q: de("q")?.trim() || undefined, pagina: Number.isInteger(n) && n > 0 ? n : 1,
    estado: uno("estado", ESTADOS), seguimiento: uno("seguimiento", ["si", "no"]), firma: uno("firma", ["per", "acu"]), estudios: uno("estudios", ["col", "bac"]), edad: uno("edad", ["men", "may"]), cupo: uno("cupo", ["si", "no"]),
  };
}
export function aQuery(f: Partial<Filtros>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && !(k === "pagina" && v === 1) && !(k === "tab" && v === "con")) p.set(k, String(v));
  const q = p.toString();
  return q ? `?${q}` : "";
}
