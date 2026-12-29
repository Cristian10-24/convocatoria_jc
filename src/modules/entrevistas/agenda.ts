// Reglas de la agenda: turnos de una jornada, cómo se reparten las personas, qué lugares quedan libres y qué cambia en la hoja
// de un panel. Funciones puras: lo que la pantalla propone lo calcula otra vez el servidor al guardar.
import type { PaisSlug } from "@/shared/config/paises";
import {
  aHora, duraJornada, EQUIPO_VACIO, instanteDe, minutos, NOMBRE_PUESTO, nombrePanel, PUESTOS, type Agenda, type CambioPanel, type Config, type EstadoJornada, type Horario, type Jornada, type MotivoSin, type Panel, type Persona, type Publico, type Puesto, type Turno,
} from "./config";

export type Mundo = { config: Config; ahora: number };
export type Tramo = { s: number; hora: string; fin: string };
/** Los turnos de una jornada, con sus horas. */
export function tramos(c: Config, desde: string): Tramo[] {
  return Array.from({ length: c.tur }, (_, i) => { const m = minutos(desde) + i * c.dur + (i >= c.des ? c.dmi : 0); return { s: i + 1, hora: aHora(m), fin: aHora(m + c.dur) }; });
}
export const descansoDe = (c: Config, desde: string): { hora: string; fin: string } | null => (c.dmi ? { hora: aHora(minutos(desde) + c.des * c.dur), fin: aHora(minutos(desde) + c.des * c.dur + c.dmi) } : null);
export const conexionDe = (c: Pick<Config, "ali">, desde: string): string => aHora(minutos(desde) - c.ali);
export const finDe = (c: Config, desde: string): string => aHora(minutos(desde) + duraJornada(c));
/** A qué hora se cita a las personas de un turno. */
export const citaHora = (c: Pick<Config, "cit">, hora: string): string => aHora(minutos(hora) - c.cit);
export const turnoDe = (j: Pick<Jornada, "n">, p: number, s: number): string => `G${j.n}-P${p + 1}S${s}`;
export const abreEn = (c: Config, j: Jornada): number => instanteDe(j.dia, conexionDe(c, j.hora));
export const estadoDe = (j: Jornada, w: Mundo): EstadoJornada => (j.cerrada ? "cer" : w.ahora < abreEn(w.config, j) ? "prog" : w.ahora < instanteDe(j.dia, finDe(w.config, j.hora)) ? "cur" : "fin");
export const inicioTurno = (t: Pick<Turno, "j" | "hora">): number => instanteDe(t.j.dia, t.hora);
export const enJornada = (j: Jornada): string[] => j.paneles.flatMap((p) => p.turnos.flat());

/** Todos los lugares ocupados de una persona, en orden de fecha. */
export function turnosDe(agenda: Pick<Agenda, "jornadas">, c: Config): Map<string, Turno[]> {
  const de = new Map<string, Turno[]>();
  for (const j of agenda.jornadas ?? []) {
    const T = tramos(c, j.hora);
    j.paneles.forEach((panel, p) => panel.turnos.forEach((ids, i) => ids.forEach((id) => { const l = de.get(id); const t = { j, p, s: i + 1, hora: T[i]?.hora ?? j.hora }; if (l) l.push(t); else de.set(id, [t]); })));
  }
  for (const l of de.values()) if (l.length > 1) l.sort((a, b) => inicioTurno(a) - inicioTurno(b));
  return de;
}

// ---------- Paneles ----------

export const panelVacio = (c: Pick<Config, "tur">): Panel => ({ enlace: "", equipo: EQUIPO_VACIO, turnos: Array.from({ length: c.tur }, () => []), v: 1, cambios: [], salieron: [], antes: [] });
/** Anota un cambio que se ve en la hoja: sube su versión. */
export function anotar(p: Panel, en: number, cambios: Omit<CambioPanel, "v" | "en">[]): Panel {
  return cambios.length ? { ...p, v: p.v + 1, cambios: [...p.cambios, ...cambios.map((x) => ({ ...x, v: p.v + 1, en }))].slice(-60) } : p;
}
export const conPanel = (j: Jornada, i: number, p: Panel): Jornada => ({ ...j, paneles: j.paneles.map((x, k) => (k === i ? p : x)) });
export function sentar(p: Panel, s: number, id: string, en: number): Panel {
  return anotar({ ...p, turnos: p.turnos.map((t, i) => (i === s - 1 ? [...t, id] : t)), salieron: p.salieron.filter((x) => x !== id) }, en, [{ tipo: "entra", id, s }]);
}
export function levantar(p: Panel, id: string, en: number): Panel {
  const s = p.turnos.findIndex((t) => t.includes(id)) + 1;
  return s ? anotar({ ...p, turnos: p.turnos.map((t) => t.filter((x) => x !== id)), salieron: [...p.salieron, id] }, en, [{ tipo: "sale", id, s }]) : p;
}
export const puestoDe = (p: Panel, u: string): Puesto | undefined => PUESTOS.find((k) => p.equipo[k].includes(u));
export const huecosDe = (j: Jornada): number => j.paneles.reduce((n, p) => n + PUESTOS.filter((k) => !p.equipo[k].length).length, 0);
/** Por qué ese equipo no puede ser: una persona solo está en un puesto de la jornada. */
export function choques(j: Jornada, i: number, equipo: Panel["equipo"], nombre: (u: string) => string): string[] {
  const mal: string[] = [], vistos = new Set<string>();
  for (const k of PUESTOS) for (const u of equipo[k]) {
    if (vistos.has(u)) mal.push(`${nombre(u)} está en dos puestos de este panel.`);
    vistos.add(u);
    j.paneles.forEach((p, x) => { const otro = x === i ? undefined : puestoDe(p, u); if (otro) mal.push(`${nombre(u)} ya está en el ${nombrePanel(x)} de esta jornada, como ${NOMBRE_PUESTO[otro]}.`); });
  }
  return [...new Set(mal)];
}

// ---------- Repartir ----------

/** Códigos de siempre para las ciudades de Colombia; los demás países usan uno solo. */
const CODIGO: Record<string, string> = { "col|bogota": "BOG", "col|medellin": "MED", "col|cali": "CAL", "col|barranquilla": "BAQ", "col|cartagena": "CTG" };
const CODIGO_PAIS: Record<PaisSlug, string> = { col: "COL", ecu: "ECU", pan: "PAN", uy: "URY" };
export const codigoDe = (n: number, pais: PaisSlug, ciudad: string | undefined): string => `G${n}${(pais === "col" && ciudad && CODIGO[ciudad]) || CODIGO_PAIS[pais]}`;
export const capacidad = (c: Pick<Config, "tur" | "por">, paneles: number): number => paneles * c.tur * c.por;
export const publicoDe = (p: Pick<Persona, "egresado">): "bac" | "col" => (p.egresado ? "bac" : "col");
export const admite = (j: Pick<Jornada, "publico">, p: Pick<Persona, "egresado">): boolean => j.publico === "mix" || j.publico === publicoDe(p);
/** Jornadas que no son como se acostumbra: colegio en la mañana o egresados en la tarde. */
export const esRara = (j: Pick<Jornada, "horario" | "publico">): boolean => (j.horario === "m" ? j.publico !== "bac" : j.publico !== "col");

export function crearJornada(x: { n: number; pais: PaisSlug; ciudades?: string[]; dia: string; horario: Horario; publico: Publico; paneles: number }, gente: readonly Persona[], c: Config): Jornada {
  const de = new Map<string, number>();
  for (const p of gente) de.set(p.lugar, (de.get(p.lugar) ?? 0) + 1);
  const ciudades = x.ciudades ?? [...de].sort((a, b) => b[1] - a[1]).map(([l]) => l), porPanel = capacidad(c, 1);
  return {
    n: x.n, codigo: codigoDe(x.n, x.pais, ciudades[0]), pais: x.pais, ciudades, dia: x.dia, horario: x.horario, hora: x.horario === "m" ? c.m : c.t, publico: x.publico,
    paneles: Array.from({ length: x.paneles }, (_, i) => ({ ...panelVacio(c), turnos: Array.from({ length: c.tur }, (_t, s) => gente.slice(i * porPanel + s * c.por, i * porPanel + (s + 1) * c.por).map((p) => p.id)) })),
  };
}

export type Propuesta = { jornadas: Jornada[]; sin: string[]; puestos: number; ultimo: number };
/**
 * Jornadas nuevas para estas personas (vienen en orden de ciudad). Egresados en la mañana y colegio en la tarde. Si las tardes no
 * alcanzan, algunos de colegio van en la mañana; si sobran tardes, reciben a los egresados que no cupieron.
 */
export function proponer(gente: readonly Persona[], a: Pick<Agenda, "jornadas" | "ultimo">, w: Mundo, paises: readonly PaisSlug[]): Propuesta {
  const c = w.config, cabe = capacidad(c, c.pan), ocupado = new Set((a.jornadas ?? []).map((j) => `${j.dia}${j.horario}`));
  const libres: Record<Horario, string[]> = { m: [], t: [] };
  for (const dia of c.dias) for (const h of ["m", "t"] as const) if (!ocupado.has(`${dia}${h}`) && instanteDe(dia, conexionDe(c, h === "m" ? c.m : c.t)) > w.ahora) libres[h].push(dia);
  type Grupo = { pais: PaisSlug; publico: Publico; gente: Persona[] };
  const van: Record<Horario, Grupo[]> = { m: [], t: [] };
  for (const pais of paises) for (const [h, publico] of [["m", "bac"], ["t", "col"]] as const) {
    const cola = gente.filter((p) => p.pais === pais && publicoDe(p) === publico);
    for (let i = 0; i < cola.length; i += cabe) van[h].push({ pais, publico, gente: cola.slice(i, i + cabe) });
  }
  const chico = (l: Grupo[]) => l.indexOf(l.reduce((x, y) => (y.gente.length < x.gente.length ? y : x)));
  while (van.t.length > libres.t.length) {
    const g = van.t.splice(chico(van.t), 1)[0]!, junto = van.m.find((x) => x.pais === g.pais && x.gente.length + g.gente.length <= cabe);
    if (junto) { junto.gente = [...junto.gente, ...g.gente]; junto.publico = "mix"; } else van.m.push(g);
  }
  // Los egresados son primero en la mañana.
  van.m.sort((x, y) => Number(x.publico === "col") - Number(y.publico === "col"));
  while (van.m.length > libres.m.length && van.t.length < libres.t.length) van.t.push(van.m.pop()!);
  const armadas: { g: Grupo; dia: string; horario: Horario }[] = [], sin: string[] = [];
  for (const h of ["m", "t"] as const) van[h].forEach((g, i) => { const dia = libres[h][i]; if (dia) armadas.push({ g, dia, horario: h }); else sin.push(...g.gente.map((p) => p.id)); });
  let ultimo = a.ultimo;
  const jornadas = armadas.sort((x, y) => `${x.dia}${x.horario}`.localeCompare(`${y.dia}${y.horario}`)).map(({ g, dia, horario }) =>
    crearJornada({ n: ++ultimo, pais: g.pais, dia, horario, publico: g.publico, paneles: Math.ceil(g.gente.length / capacidad(c, 1)) }, g.gente, c));
  return { jornadas, sin, ultimo, puestos: gente.length - sin.length };
}

export type Libre = { p: number; s: number; hora: string; hay: number };
/** Turnos con lugar de una jornada que todavía no empieza. */
export function libresDe(j: Jornada, w: Mundo): Libre[] {
  if (estadoDe(j, w) !== "prog") return [];
  const T = tramos(w.config, j.hora);
  return j.paneles.flatMap((panel, p) => panel.turnos.flatMap((ids, i) => (ids.length < w.config.por && T[i] ? [{ p, s: i + 1, hora: T[i].hora, hay: ids.length }] : [])));
}
/** Da los lugares libres de su ciudad a quienes no tienen turno. */
export function llenar(gente: readonly Persona[], jornadas: readonly Jornada[], w: Mundo): { jornadas: Jornada[]; sin: string[]; puestos: number } {
  const nuevas = [...jornadas], sin: string[] = [];
  for (const p of gente) {
    let puesta = false;
    for (let i = 0; i < nuevas.length && !puesta; i++) {
      const j = nuevas[i]!;
      if (j.pais !== p.pais || !j.ciudades.includes(p.lugar) || !admite(j, p)) continue;
      const l = libresDe(j, w)[0];
      if (!l) continue;
      nuevas[i] = conPanel(j, l.p, sentar(j.paneles[l.p]!, l.s, p.id, w.ahora));
      puesta = true;
    }
    if (!puesta) sin.push(p.id);
  }
  return { jornadas: nuevas, sin, puestos: gente.length - sin.length };
}

/** Lo que hay que saber antes de poner a una persona en esa jornada. */
export function avisosDe(p: Persona, j: Jornada, ciudad: (l: string) => string): string[] {
  const punto = (t: string) => t.replace(/\.$/, "");
  return [
    ...(admite(j, p) ? [] : [p.egresado ? `Ya es bachiller y esa jornada es de colegio, en la ${j.horario === "m" ? "mañana" : "tarde"}.` : `Es de colegio y esa jornada es de egresados, en la ${j.horario === "m" ? "mañana. Puede cruzarse con sus clases" : "tarde"}.`]),
    ...(j.ciudades.includes(p.lugar) ? [] : [`Es de ${punto(p.ciudad)} y esa jornada es de ${punto(j.ciudades.map(ciudad).join(", ").replace(/, ([^,]*)$/, " y $1"))}.`]),
  ];
}
export type { MotivoSin };
