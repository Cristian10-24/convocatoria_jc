// Cómo leer lo que respondió cada persona: con el formulario que tenía a la vista. Es para el panel, que mira los cuatro países.
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { DEFINICIONES } from "../config/paises";
import type { DefinicionPais } from "../config/tipos";
import type { Inscripcion } from "../repository";
import type { Version } from "./almacen";
import { aplicarAjustes } from "./aplicar";

export type Formularios = {
  /** El formulario con el que se respondió. */
  de(doc: Pick<Inscripcion, "pais" | "formulario">): DefinicionPais;
  /** El publicado hoy. */
  actual(pais: PaisSlug): DefinicionPais;
  /** Todas las preguntas agregadas que alguna vez se publicaron, con su texto más reciente. */
  extras: { id: string; texto: string; sensible: boolean }[];
};

export const DEL_CODIGO: Formularios = { de: (d) => DEFINICIONES[d.pais], actual: (p) => DEFINICIONES[p], extras: [] };

export function armarFormularios(versiones: Version[]): Formularios {
  if (!versiones.length) return DEL_CODIGO;
  const defs = new Map<string, DefinicionPais>(versiones.flatMap((v) => PAISES.map((p) => [`${v.n}:${p}`, aplicarAjustes(DEFINICIONES[p], v.ajustes, v.n, v.retiradas)] as const)));
  const n = versiones.at(-1)!.n, extras = new Map<string, Formularios["extras"][number]>();
  for (const v of versiones) for (const q of v.ajustes.nuevas) extras.set(q.id, { id: q.id, texto: q.texto, sensible: q.paso === "sociodemograficos" || Boolean(extras.get(q.id)?.sensible) });
  return { de: (d) => defs.get(`${d.formulario ?? 0}:${d.pais}`) ?? DEFINICIONES[d.pais], actual: (p) => defs.get(`${n}:${p}`)!, extras: [...extras.values()] };
}
