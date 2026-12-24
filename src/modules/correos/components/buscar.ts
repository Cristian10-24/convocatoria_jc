const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Todas las palabras buscadas están en alguno de los textos, sin importar tildes. */
export function coincide(q: string | undefined, ...textos: string[]): boolean {
  const t = plano(textos.join(" "));
  return plano(q ?? "").split(/\s+/).filter(Boolean).every((p) => t.includes(p));
}
