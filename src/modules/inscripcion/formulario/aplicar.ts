// Une lo publicado en el panel con el formulario del código de UN país. Función pura: no conoce a los demás países, así que un
// país con problemas no afecta al resto. Sin ajustes devuelve la misma definición, sin tocarla.
import type { PaisSlug } from "@/shared/config/paises";
import type { Condicion, DefinicionPais, IdPaso, Opcion, PreguntaExtra, TextoTrato } from "../config/tipos";
import { opcionesDe } from "../opciones";
import { opcionesEn, sinCambios, type Ajustes, type Campos, type Op } from "./modelo";

export type Retiradas = Partial<Record<PaisSlug, Record<string, Opcion[]>>>;

const aOpciones = (l: Op[]): Opcion[] => l.map((o) => ({ id: o.id, etiqueta: o.texto }));
const conTrato = (tu: string, vos: string): TextoTrato => (tu === vos ? tu : { tu, vos });

export function aplicarAjustes(def: DefinicionPais, a: Ajustes, version: number, retiradas: Retiradas = {}): DefinicionPais {
  if (!version && sinCambios(a)) return def;
  const { pais } = def, vos = def.config.trato === "vos";
  const etiquetas = { ...def.etiquetas }, listas: Record<string, Opcion[]> = {}, obligatoria: Record<string, boolean> = {}, condiciones: Record<string, Condicion> = {}, extras: Record<string, PreguntaExtra> = {};
  let escalaNotas = def.config.escalaNotas;
  const pasos = new Map<IdPaso, string[]>(def.pasos.map((p) => [p.id, [...p.campos]]));
  const donde = (id: string) => [...pasos].find(([, campos]) => campos.includes(id))?.[0];
  const quitar = (id: string) => { for (const [p, campos] of pasos) pasos.set(p, campos.filter((c) => c !== id)); };
  const poner = (id: string, paso: IdPaso) => { quitar(id); pasos.get(paso)?.push(id); };
  /** Lo que se cambia igual en una pregunta del código que en una nueva. */
  const comun = (id: string, q: Partial<Campos>) => {
    if (q.obligatoria !== undefined) obligatoria[id] = q.obligatoria;
    if (q.si !== undefined) condiciones[id] = q.si ?? "siempre";
  };

  for (const [id, c] of Object.entries(a.cambios)) {
    const texto = vos ? c.vos === "" ? c.texto : c.vos : c.texto, ayuda = vos ? c.ayudaVos : c.ayuda;
    if (texto !== undefined || ayuda !== undefined) etiquetas[id] = { ...etiquetas[id], ...(texto !== undefined ? { etiqueta: texto } : {}), ...(ayuda !== undefined ? { ayuda } : {}) };
    if (c.opciones) listas[id] = aOpciones(opcionesEn({ opciones: c.opciones }, pais));
    if (id === "promedio" && c.limites?.[pais]) escalaNotas = c.limites[pais];
    comun(id, c);
    const era = donde(id), va = c.paises ? c.paises.includes(pais) : Boolean(era);
    if (c.eliminada || c.oculta || !va) quitar(id);
    else if (c.paso ? c.paso !== era : !era) poner(id, c.paso ?? PASO_ORIGINAL[id] ?? "cierre");
  }
  for (const q of a.nuevas) {
    if (!q.paises.includes(pais) || q.oculta) continue;
    comun(q.id, q);
    const limites = q.tipo === "numero" ? q.limites?.[pais] : undefined;
    extras[q.id] = {
      tipo: q.tipo, etiqueta: conTrato(q.texto, q.vos || q.texto), ...(q.ayuda || q.ayudaVos ? { ayuda: conTrato(q.ayuda, q.ayudaVos) } : {}),
      ...(q.tipo === "una" || q.tipo === "varias" ? { opciones: aOpciones(opcionesEn(q, pais)) } : {}), ...(limites ? { limites } : {}), ...(q.paso === "sociodemograficos" ? { sensible: true } : {}),
    };
    poner(q.id, q.paso);
  }
  for (const [paso, orden] of Object.entries(a.orden) as [IdPaso, string[]][]) {
    const puesto = (id: string) => { const i = orden.indexOf(id); return i < 0 ? orden.length : i; };
    pasos.set(paso, [...(pasos.get(paso) ?? [])].sort((x, y) => puesto(x) - puesto(y)));
  }
  return {
    ...def, version, etiquetas, listas, obligatoria, condiciones, extras, retiradas: retiradas[pais] ?? {},
    config: { ...def.config, escalaNotas },
    pasos: def.pasos.map((p) => ({ ...p, campos: pasos.get(p.id)! })),
  };
}

/** Paso de las preguntas que solo tienen algunos países, para cuando se agregan a otro. */
const PASO_ORIGINAL: Record<string, IdPaso> = { laboral: "perfil", vivienda: "sociodemograficos", estrato: "sociodemograficos", nucleo: "sociodemograficos", elementos: "sociodemograficos", servicios: "sociodemograficos" };

/** Al publicar `nueva`: las opciones que ofrecía `anterior` (o ya estaban retiradas) y que ahora no se ofrecen. */
export function opcionesRetiradas(anterior: DefinicionPais, nueva: DefinicionPais, campos: readonly string[]): Record<string, Opcion[]> {
  const salida: Record<string, Opcion[]> = {};
  for (const c of campos) {
    const ahora = new Set((opcionesDe(nueva, c) ?? []).map((o) => o.id)), vistas = new Set<string>();
    const quedan = [...(opcionesDe(anterior, c) ?? []), ...(anterior.retiradas?.[c] ?? [])].filter((o) => !ahora.has(o.id) && !vistas.has(o.id) && vistas.add(o.id));
    if (quedan.length) salida[c] = quedan;
  }
  return salida;
}
