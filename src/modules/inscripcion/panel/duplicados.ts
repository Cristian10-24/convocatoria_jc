// Posibles duplicados: inscripciones que comparten correo, WhatsApp, número de documento, o nombre y fecha de nacimiento.
// Solo señala: hermanos y familias comparten datos, así que decide una persona y nada se borra ni se bloquea solo.
import "server-only";
import { entorno } from "@/shared/config/env";
import { esPais, type PaisSlug } from "@/shared/config/paises";
import { mismoNombre, palabrasNombre } from "@/shared/validation/textos";
import { coleccion, type Inscripcion } from "../repository";
import type { AlcancePanel } from "./filtros";

export const MOTIVOS = ["documento", "nombre", "correo", "whatsapp"] as const;
export type Motivo = (typeof MOTIVOS)[number];
export type Candidata = Pick<Inscripcion, "nombres" | "apellidos" | "fechaNacimiento" | "correo" | "whatsapp" | "tipoDocumento" | "documento" | "radicado" | "creadoEn"> & { id: string; pais: PaisSlug };
/** `motivos` va del más fuerte al más débil; las inscripciones, de la más antigua a la más reciente. */
export type GrupoDuplicado = { motivos: Motivo[]; inscripciones: Candidata[] };

const nombre = (c: Candidata) => `${c.nombres} ${c.apellidos}`;

/** Agrupa las que se conectan por cualquier motivo, aunque sea a través de otra. Función pura. */
export function agruparDuplicados(todas: Candidata[]): GrupoDuplicado[] {
  const padre = todas.map((_, i) => i);
  const raiz = (i: number): number => {
    while (padre[i] !== i) i = padre[i] = padre[padre[i]!]!;
    return i;
  };
  const uniones: [number, Motivo][] = [];
  const unir = (a: number, b: number, motivo: Motivo) => {
    padre[raiz(b)] = raiz(a);
    uniones.push([a, motivo]);
  };
  const porClave = (clave: (c: Candidata) => string) => {
    const m = new Map<string, number[]>();
    todas.forEach((c, i) => {
      const k = clave(c);
      if (k) m.set(k, [...(m.get(k) ?? []), i]);
    });
    return [...m.values()].filter((g) => g.length > 1);
  };
  const iguales: [Motivo, (c: Candidata) => string][] = [
    ["documento", (c) => c.documento.replace(/[^0-9A-Z]/gi, "").toUpperCase()],
    ["correo", (c) => c.correo.toLowerCase()],
    ["whatsapp", (c) => c.whatsapp],
  ];
  for (const [motivo, clave] of iguales) for (const g of porClave(clave)) for (const i of g.slice(1)) unir(g[0]!, i, motivo);
  // Nombre: "Juan Gómez" y "Juan Carlos Gómez Ruiz" con la misma fecha de nacimiento.
  for (const g of porClave((c) => c.fechaNacimiento)) {
    g.forEach((a, i) => g.slice(i + 1).forEach((b) => {
      if (palabrasNombre(nombre(todas[a]!)).length && palabrasNombre(nombre(todas[b]!)).length && mismoNombre(nombre(todas[a]!), nombre(todas[b]!))) unir(a, b, "nombre");
    }));
  }
  const grupos = new Map<number, { motivos: Set<Motivo>; indices: number[] }>();
  for (const [i, motivo] of uniones) {
    const r = raiz(i);
    const g = grupos.get(r) ?? { motivos: new Set<Motivo>(), indices: [] };
    g.motivos.add(motivo);
    grupos.set(r, g);
  }
  todas.forEach((_, i) => grupos.get(raiz(i))?.indices.push(i));
  return [...grupos.values()]
    .map((g) => ({ motivos: MOTIVOS.filter((m) => g.motivos.has(m)), inscripciones: g.indices.map((i) => todas[i]!).sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime()) }))
    .sort((a, b) => MOTIVOS.indexOf(a.motivos[0]!) - MOTIVOS.indexOf(b.motivos[0]!) || b.inscripciones.at(-1)!.creadoEn.getTime() - a.inscripciones.at(-1)!.creadoEn.getTime());
}

/** Posibles duplicados de los países que ve la persona. */
export async function posiblesDuplicados(alcance: AlcancePanel): Promise<GrupoDuplicado[]> {
  const docs = await (await coleccion())
    .find({ convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: alcance.paises.filter(esPais) } })
    .project<Omit<Candidata, "id"> & Pick<Inscripcion, "_id">>({ nombres: 1, apellidos: 1, fechaNacimiento: 1, correo: 1, whatsapp: 1, tipoDocumento: 1, documento: 1, radicado: 1, creadoEn: 1, pais: 1 })
    .toArray();
  return agruparDuplicados(docs.map(({ _id, ...d }) => ({ ...d, id: _id.toHexString() })));
}
