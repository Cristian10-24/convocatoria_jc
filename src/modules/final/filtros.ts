// Lo que va en la dirección de la selección final. Un valor raro se ignora.
export type Vista = "formula" | "cupos" | "resultado";
export type Filtros = { vista: Vista; /** «col|bogota»: la fórmula o el resultado de esa ciudad. */ ciudad?: string; lista: "sel" | "esp"; q?: string; estudios?: "col" | "bac"; edad?: "men" | "may"; razon?: "pun" | "min" | "mano"; mano?: "si"; pagina: number };
type Crudo = Record<string, string | string[] | undefined>;
export function leerFiltros(p: Crudo): Filtros {
  const de = (k: string) => { const v = p[k]; return typeof v === "string" && v ? v.slice(0, 80) : undefined; };
  const uno = <T extends string>(k: string, l: readonly T[]): T | undefined => l.find((x) => x === de(k));
  const n = Number(de("pagina"));
  return {
    vista: uno("vista", ["formula", "cupos", "resultado"]) ?? "formula", ciudad: /^[a-z]{2,3}\|[a-z0-9_-]{1,40}$/.test(de("ciudad") ?? "") ? de("ciudad") : undefined, lista: uno("lista", ["sel", "esp"]) ?? "sel", q: de("q")?.trim() || undefined,
    estudios: uno("estudios", ["col", "bac"]), edad: uno("edad", ["men", "may"]), razon: uno("razon", ["pun", "min", "mano"]), mano: uno("mano", ["si"]), pagina: Number.isInteger(n) && n > 0 ? n : 1,
  };
}
export function aQuery(f: Partial<Filtros>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && !(k === "pagina" && v === 1) && !(k === "vista" && v === "formula") && !(k === "lista" && v === "sel")) p.set(k, String(v));
  const q = p.toString();
  return q ? `?${q}` : "";
}
const plano = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const coincide = (q: string | undefined, ...textos: string[]): boolean => !q || plano(q).split(/\s+/).every((w) => plano(textos.join(" ")).includes(w));
