// Comparar lo que alguien escribió a mano. Funciones puras.
export const plano = (t: string): string => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();
/** «1.234.567-8» y «12345678» son el mismo documento. */
export const numeroDocumento = (t: string): string => { const x = plano(t).replace(/[^a-z0-9]/g, ""); return /^\d+$/.test(x) ? x.replace(/^0+/, "") : x; };
const palabras = (t: string): string[] => plano(t).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2);
/** Comparten al menos una palabra. Sin nombre en uno de los dos, no hay con qué comparar y se acepta. */
export function seParecen(a: string, b: string): boolean {
  const x = palabras(a), y = new Set(palabras(b));
  return !x.length || !y.size || x.some((w) => y.has(w));
}
/** Las mismas palabras, en cualquier orden, o todas las de uno están en el otro. */
export function mismoNombre(a: string, b: string): boolean {
  const x = palabras(a), y = palabras(b), [corto, largo] = x.length < y.length ? [x, y] : [y, x];
  return corto.length > 1 && corto.every((w) => largo.includes(w));
}
export const coincide = (q: string | undefined, ...textos: string[]): boolean => !q || plano(q).split(" ").every((w) => plano(textos.join(" ")).includes(w));
