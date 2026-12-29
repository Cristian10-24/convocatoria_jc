// Lo que va en la dirección de las pantallas de entrevistas. Un valor raro se ignora.
import { esPais, type PaisSlug } from "@/shared/config/paises";
import { ESTADO_JORNADA, ESTADO_PERSONA, MAX_PANELES, MOTIVOS, PUESTOS, type EstadoJornada, type EstadoPersona, type Horario, type Motivo, type Puesto } from "./config";

export const VISTAS = ["jornadas", "sin", "jurados", "config", "propuesta"] as const;
export type Vista = (typeof VISTAS)[number];
export type Filtros = {
  vista: Vista; q?: string; pais?: PaisSlug; ciudad?: string; horario?: Horario; estado?: EstadoJornada; equipo?: "si" | "no"; motivo?: Motivo; estudios?: "bac" | "col"; puesto?: Puesto; org?: string;
  /** Una jornada: su hoja General, el panel, y el estado y el turno de cada persona. */
  ver?: "general"; panel: number; persona?: EstadoPersona; turno?: number; pagina: number;
};
export type Crudo = Record<string, string | string[] | undefined>;
export function leerFiltros(p: Crudo): Filtros {
  const de = (k: string) => { const v = p[k]; return typeof v === "string" && v ? v.slice(0, 80) : undefined; };
  const uno = <T extends string>(k: string, l: readonly T[]): T | undefined => l.find((x) => x === de(k));
  const entero = (k: string, a: number, b: number) => { const n = Number(de(k) ?? NaN); return Number.isInteger(n) && n >= a && n <= b ? n : undefined; }, pais = de("pais");
  return {
    vista: uno("vista", VISTAS) ?? "jornadas", q: de("q")?.trim() || undefined, pais: esPais(pais) ? pais : undefined, ciudad: de("ciudad"), horario: uno("horario", ["m", "t"]), estado: uno("estado", Object.keys(ESTADO_JORNADA) as EstadoJornada[]), equipo: uno("equipo", ["si", "no"]),
    motivo: uno("motivo", MOTIVOS), estudios: uno("estudios", ["bac", "col"]), puesto: uno("puesto", PUESTOS), org: de("org"),
    ver: uno("ver", ["general"]), panel: entero("panel", 0, MAX_PANELES - 1) ?? 0, persona: uno("persona", Object.keys(ESTADO_PERSONA) as EstadoPersona[]), turno: entero("turno", 1, 14), pagina: entero("pagina", 1, 100_000) ?? 1,
  };
}
export function aQuery(f: Partial<Filtros>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && !(k === "pagina" && v === 1) && !(k === "vista" && v === "jornadas") && !(k === "panel" && v === 0)) p.set(k, String(v));
  const q = p.toString();
  return q ? `?${q}` : "";
}
const plano = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const coincide = (q: string | undefined, ...textos: string[]): boolean => !q || plano(textos.join(" ")).includes(plano(q));
