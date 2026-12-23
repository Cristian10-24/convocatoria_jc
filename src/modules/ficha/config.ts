// Pestañas de la ficha y de dónde se llegó, leídas de la dirección. Un valor raro se ignora.
export const MAX_COMENTARIO = 1000;

export const PESTANAS = ["datos", "fase2", "entrevista", "contrato", "correos", "comentarios"] as const;
export type Pestana = (typeof PESTANAS)[number];
export const NOMBRE_PESTANA: Record<Pestana, string> = { datos: "Datos", fase2: "Fase 2", entrevista: "Entrevista", contrato: "Contrato", correos: "Correos", comentarios: "Comentarios" };

/** A dónde vuelve el enlace de arriba. */
export const ORIGENES = {
  f1: { texto: "Volver a Fase 1", href: "/admin/seleccion/fase-1?paso=3" },
  f2: { texto: "Volver a Fase 2", href: "/admin/seleccion/fase-2" },
  lista: { texto: "Volver a Inscritos", href: "/admin/inscritos" },
} as const;
export type Origen = keyof typeof ORIGENES;

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
export function leerFicha(p: Record<string, string | string[] | undefined>): { ver: Pestana; de: Origen } {
  const ver = uno(p.ver), de = uno(p.de);
  return { ver: PESTANAS.find((x) => x === ver) ?? "datos", de: de === "f1" || de === "f2" ? de : "lista" };
}
export function enlaceFicha(id: string, ver: Pestana, de: Origen): string {
  const p = new URLSearchParams({ ...(ver === "datos" ? {} : { ver }), ...(de === "lista" ? {} : { de }) }).toString();
  return `/admin/inscritos/${id}${p ? `?${p}` : ""}`;
}
