// Las jornadas de entrevistas en el panel: leer, crear, mover y cerrar. El servidor calcula otra vez cada cambio con su propia
// hora y con los países de quien lo pide.
import "server-only";
import { createHash } from "node:crypto";
import { aLocal } from "@/shared/config/calendario";
import type { Fase } from "@/shared/config/fases";
import type { PaisSlug } from "@/shared/config/paises";
import type { AccionAgenda } from "./acciones";
import { admite, anotar, capacidad, choques, conPanel, crearJornada, enJornada, estadoDe, inicioTurno, levantar, libresDe, llenar, panelVacio, proponer, sentar, tramos, turnoDe, turnosDe, type Mundo, type Propuesta } from "./agenda";
import { configInicial, cuantas, cuando, diaLargo, horaLegible, instanteDe, MINUTOS_SIN_SENAL, nombreDe, nombrePanel, PUESTOS, type Agenda, type Config, type EstadoJornada, type Horario, type Jornada, type Motivo, type Panel, type Persona, type Puesto, type Turno, type Usuario } from "./config";
import { filaDe, type DePersona, type Fila } from "./notas";
import { guardarAgenda, leerAgenda, leerNotas, leerSenales, marcarSenal, resolverCasilla, type LugarNota, type NotaLeida, type Senal } from "./repository";

export type Lugar = { id: string; pais: PaisSlug; nombre: string };
/** Lo que las entrevistas necesitan de otros módulos (`src/app/_datos/entrevistas.ts`). */
export type Fuente = {
  fase(): Promise<Fase | undefined>;
  /** Quienes pasaron la fase 2. null: todavía no está confirmada. */
  personas(): Promise<Persona[] | null>;
  lugares(): Promise<Lugar[]>;
  /** Las cuentas con rol de jurado, y las de estos ids aunque ya no lo tengan. */
  jurados(ids: string[]): Promise<Usuario[]>;
};
export type Actor = { id: string; nombre: string };
export type Alcance = { paises: readonly PaisSlug[] };

export type Contexto = {
  agenda: Agenda; w: Mundo; fase: Fase | undefined; personas: Map<string, Persona> | null; jurados: Map<string, Usuario>; lugares: Lugar[];
  notas: Map<string, DePersona>; leidas: NotaLeida[]; senales: Map<string, Senal>; turnos: Map<string, Turno[]>;
};
export const idsEquipos = (a: Agenda): string[] => [...new Set((a.jornadas ?? []).flatMap((j) => j.paneles.flatMap((p) => PUESTOS.flatMap((k) => p.equipo[k]))))];
export function porPersona(l: readonly NotaLeida[]): Map<string, DePersona> {
  const m = new Map<string, DePersona>();
  for (const n of l) { const k = `${n.jornada}|${n.panel}|${n.persona}`; m.set(k, { ...m.get(k), [n.puesto]: n }); }
  return m;
}
export async function contexto(fuente: Fuente, ahora = Date.now(), jornada?: number): Promise<Contexto> {
  const f = jornada === undefined ? {} : { jornada };
  const [agenda, fase, personas, lugares, leidas, senales] = await Promise.all([leerAgenda(), fuente.fase(), fuente.personas(), fuente.lugares(), leerNotas(f), leerSenales(f)]);
  const jurados = (await fuente.jurados(idsEquipos(agenda))).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")), w = { config: agenda.config ?? configInicial(fase), ahora };
  return {
    agenda, fase, lugares, w, leidas, personas: personas && new Map(personas.map((p) => [p.id, p])), jurados: new Map(jurados.map((j) => [j.id, j])),
    notas: porPersona(leidas), senales: new Map(senales.map((s) => [`${s.jornada}|${s.panel}|${s.puesto}`, s])), turnos: turnosDe(agenda, w.config),
  };
}
export const nombreJurado = (c: Pick<Contexto, "jurados">, id: string): string => c.jurados.get(id)?.nombre ?? "Usuario retirado";
export const ciudadDe = (c: Pick<Contexto, "lugares">) => { const m = new Map(c.lugares.map((l) => [l.id, l.nombre])); return (id: string): string => m.get(id) ?? "Otra ciudad"; };
export const jornadaEn = (c: Contexto, alcance: Alcance, n: number): Jornada | undefined => c.agenda.jornadas?.find((j) => j.n === n && alcance.paises.includes(j.pais));

export function filaEn(c: Pick<Contexto, "notas" | "w">, t: Turno, id: string): Fila {
  const a = inicioTurno(t);
  return filaDe(c.notas.get(`${t.j.n}|${t.p}|${id}`) ?? {}, { empezo: c.w.ahora >= a, paso: c.w.ahora >= a + c.w.config.dur * 60_000 });
}
/** El último turno de cada persona: si faltó y se le dio otra fecha, vale el nuevo. */
export const ultimoTurno = (c: Pick<Contexto, "turnos">, id: string): Turno | undefined => c.turnos.get(id)?.at(-1);

export type SinTurno = { p: Persona; motivo: Motivo; turno?: Turno };
export function sinTurno(c: Contexto, alcance: Alcance): SinTurno[] {
  const no = new Set(c.agenda.norepro);
  return [...(c.personas?.values() ?? [])].flatMap((p): SinTurno[] => {
    if (p.repetida || !alcance.paises.includes(p.pais) || no.has(p.id)) return [];
    const t = ultimoTurno(c, p.id);
    if (t) return filaEn(c, t, p.id).estado === "no" ? [{ p, motivo: "falto", turno: t }] : [];
    return [{ p, motivo: c.agenda.sin[p.id] ?? "por" }];
  });
}
/** Quienes esperan turno, en el orden de las ciudades. */
export function esperan(c: Contexto, alcance: Alcance): Persona[] {
  const orden = new Map(c.lugares.map((l, i) => [l.id, i]));
  return sinTurno(c, alcance).filter((x) => x.motivo !== "falto").map((x) => x.p).sort((a, b) => (orden.get(a.lugar) ?? 999) - (orden.get(b.lugar) ?? 999) || a.radicado.localeCompare(b.radicado));
}
export const misJornadas = (c: Contexto, alcance: Alcance): Jornada[] => (c.agenda.jornadas ?? []).filter((j) => alcance.paises.includes(j.pais));
export const proponerPara = (c: Contexto, alcance: Alcance): Propuesta => proponer(esperan(c, alcance), c.agenda, c.w, (["ecu", "col", "uy", "pan"] as const).filter((p) => alcance.paises.includes(p)));
export const huellaDe = (p: Propuesta): string => createHash("sha256").update(JSON.stringify(p.jornadas.map((j) => [j.n, j.dia, j.horario, j.ciudades, j.paneles.map((x) => x.turnos)]))).digest("base64url").slice(0, 22);
export const estadoJornada = (c: Contexto, j: Jornada): EstadoJornada => estadoDe(j, c.w);

/** Notas que llegaron y no se aplicaron solas, de una jornada. */
export const porRevisar = (c: Contexto, n: number) => c.leidas.filter((x) => x.jornada === n).flatMap((x) => x.pendientes.map((cambio) => ({ ...cambio, panel: x.panel, persona: x.persona, puesto: x.puesto, actual: x[cambio.campo] })));
export function filasDe(c: Contexto, j: Jornada, p: number): { id: string; t: Turno; fila: Fila }[] {
  const T = tramos(c.w.config, j.hora);
  return j.paneles[p]!.turnos.flatMap((ids, i) => ids.filter((id) => c.personas?.has(id)).map((id) => { const t = { j, p, s: i + 1, hora: T[i]!.hora }; return { id, t, fila: filaEn(c, t, id) }; }));
}
/** Los puestos de un panel que nadie ha impreso con la versión de ahora, cuando antes sí imprimió otra. */
export const hojasViejas = (c: Pick<Contexto, "senales">, j: Jornada, p: number): { puesto: Puesto; v: number; en: Date }[] => PUESTOS.flatMap((k) => { const i = c.senales.get(`${j.n}|${p}|${k}`)?.impresa; return i && i.v < j.paneles[p]!.v ? [{ puesto: k, ...i }] : []; });

// ---------- Cambios ----------

export type Resultado = { ok: true; aviso: string; /** Para la auditoría, sin nombres de postulantes. */ cambio: string; /** La jornada recién creada. */ n?: number } | { ok: false; error: "conflicto" | "no_encontrado" | "datos"; mensaje: string };
const no = (mensaje: string, error: "conflicto" | "no_encontrado" | "datos" = "datos"): Resultado => ({ ok: false, error, mensaje });
export const CAMBIO = "Alguien cambió la agenda mientras tanto y no guardamos lo tuyo. Recarga la página para ver lo último.";
const YA_NO = "Esa jornada o esa persona ya no está donde la viste. Recarga la página.";
const donde = (t: Turno) => `${t.j.codigo}, ${nombrePanel(t.p)}, turno S${t.s} (${diaLargo(t.j.dia)}, ${horaLegible(t.hora)})`;
export const ordenar = (l: Jornada[]): Jornada[] => l.sort((a, b) => `${a.dia}${a.horario}`.localeCompare(`${b.dia}${b.horario}`));
const cambiar = (l: readonly Jornada[], j: Jornada): Jornada[] => l.map((x) => (x.n === j.n ? j : x));
const sinClaves = <T,>(o: Record<string, T>, ids: readonly string[]): Record<string, T> => { const v = new Set(ids); return Object.fromEntries(Object.entries(o).filter(([k]) => !v.has(k))); };
/** Ya tiene alguna nota o algo escrito en ese panel. */
const conNotas = (c: Contexto, n: number, id?: string): boolean => c.leidas.some((x) => x.jornada === n && (!id || x.persona === id) && Boolean(x.p1 || x.p2 || x.p3 || x.com || x.dis || x.pre || x.pendientes.length));

export async function cambiarAgenda(fuente: Fuente, alcance: Alcance, actor: Actor, a: AccionAgenda, ahora = Date.now()): Promise<Resultado> {
  const en = new Date(ahora), c = await contexto(fuente, ahora);
  if (a.accion === "imprimi") {
    const j = jornadaEn(c, alcance, a.n);
    if (!j || a.hojas.some((h) => !j.paneles[h.p])) return no(YA_NO, "no_encontrado");
    await Promise.all(a.hojas.map((h) => marcarSenal({ jornada: j.n, panel: h.p, puesto: h.puesto }, { impresa: { v: Math.min(h.v, j.paneles[h.p]!.v), en } })));
    return { ok: true, aviso: "", cambio: `imprimió ${cuantas(a.hojas.length, "hoja", "hojas")} de ${j.codigo}` };
  }
  if (a.accion === "revisar") {
    const j = jornadaEn(c, alcance, a.n);
    if (!j) return no(YA_NO, "no_encontrado");
    if (a.usar && !j.paneles[a.p]?.turnos.some((t) => t.includes(a.persona))) return no("Esa persona ya no está en este panel. Solo se puede descartar.", "conflicto");
    if (!(await decidir(c.leidas, { jornada: j.n, panel: a.p, persona: a.persona, puesto: a.puesto }, a.id, a.usar, actor, en))) return no("Esa nota ya se revisó.", "conflicto");
    return { ok: true, aviso: a.usar ? "Guardamos la nota que llegó." : "Dejamos la nota que estaba.", cambio: `${a.usar ? "aplicó" : "descartó"} una nota por revisar: ${j.codigo}, ${nombrePanel(a.p)}, inscripción ${c.personas?.get(a.persona)?.radicado ?? a.persona}` };
  }
  if (a.revision !== c.agenda.revision) return no(CAMBIO, "conflicto");
  const r = aplicar(c, alcance, a, actor);
  if ("ok" in r) return r;
  // Con la primera acción queda fija la configuración con la que se calculó.
  if (!(await guardarAgenda({ ...c.agenda, config: c.agenda.config ?? c.w.config, ...r.agenda }, actor.nombre, en))) return no(CAMBIO, "conflicto");
  return { ok: true, aviso: r.aviso, cambio: r.cambio, ...(r.n ? { n: r.n } : {}) };
}
/** Decide una nota por revisar. Si en la misma casilla quedaron otras más viejas de la misma persona, se descartan. */
export async function decidir(leidas: readonly NotaLeida[], l: LugarNota, id: string, usar: boolean, quien: Actor, en: Date): Promise<boolean> {
  const n = leidas.find((x) => x.jornada === l.jornada && x.panel === l.panel && x.persona === l.persona && x.puesto === l.puesto), c = n?.pendientes.find((x) => x.id === id);
  if (!n || !c || !(await resolverCasilla(l, id, usar, quien, en))) return false;
  for (const x of n.pendientes) if (x.id !== id && x.campo === c.campo && x.por === c.por) await resolverCasilla(l, x.id, false, quien, en);
  return true;
}

type Aplicado = { agenda: Partial<Agenda>; aviso: string; cambio: string; n?: number };
function aplicar(c: Contexto, alcance: Alcance, a: Exclude<AccionAgenda, { accion: "revisar" | "imprimi" }>, actor: Actor): Aplicado | Resultado {
  const { agenda, w } = c, js = agenda.jornadas ?? [], ahora = w.ahora;
  if (a.accion === "configurar") return configurar(c, a.config);
  if (a.accion === "jurado") {
    const u = c.jurados.get(a.id);
    return u ? { agenda: { jurados: { ...agenda.jurados, [a.id]: { org: a.org, tel: a.tel } } }, aviso: `Guardamos los datos de ${u.nombre}.`, cambio: `cambió la organización o el celular de un jurado: ${u.nombre}` } : no("Ese jurado ya no tiene cuenta.", "no_encontrado");
  }
  if (!c.personas) return no("Primero hay que confirmar la fase 2.", "conflicto");
  const j = "n" in a ? jornadaEn(c, alcance, a.n) : undefined;
  if ("n" in a && !j) return no(YA_NO, "no_encontrado");
  switch (a.accion) {
    case "proponer": {
      if (misJornadas(c, alcance).length) return no("Ya hay jornadas creadas.", "conflicto");
      const p = proponerPara(c, alcance);
      if (huellaDe(p) !== a.huella) return no("La propuesta cambió desde que la viste. Revísala otra vez.", "conflicto");
      if (!p.puestos) return no("No hay a quién darle turno.");
      const sin = sinClaves(agenda.sin, p.jornadas.flatMap(enJornada));
      for (const id of p.sin) sin[id] = "lleno";
      return { agenda: { jornadas: ordenar([...js, ...p.jornadas]), ultimo: p.ultimo, sin }, aviso: `Creaste ${cuantas(p.jornadas.length, "jornada", "jornadas")} con ${cuantas(p.puestos, "persona", "personas")}. Falta asignar los equipos y avisar desde Correos.`, cambio: `creó ${p.jornadas.length} jornadas con ${p.puestos} personas` };
    }
    case "crear": {
      const error = errorJornada(c, alcance, a);
      if (error) return no(error, "conflicto");
      const van = esperan(c, alcance).filter((p) => a.ciudades.includes(p.lugar) && admite(a, p)).slice(0, capacidad(w.config, a.paneles)), n = agenda.ultimo + 1, nueva = crearJornada({ ...a, n }, van, w.config);
      return { agenda: { jornadas: ordenar([...js, nueva]), ultimo: n, sin: sinClaves(agenda.sin, van.map((p) => p.id)) }, n, aviso: `Creaste ${nueva.codigo} con ${cuantas(van.length, "persona", "personas")}. Falta asignar el equipo de cada panel.`, cambio: `creó la jornada ${nueva.codigo} con ${van.length} personas` };
    }
    case "editar": {
      if (estadoDe(j!, w) !== "prog") return no("La jornada ya empezó: no se puede editar.", "conflicto");
      if (a.ciudades.some((x) => !c.lugares.some((l) => l.id === x && l.pais === j!.pais))) return no("Esa ciudad no es del país de la jornada.");
      const sobran = j!.paneles.slice(a.paneles);
      if (sobran.some((p) => p.turnos.some((t) => t.length))) return no(`${nombrePanel(a.paneles)} tiene personas. Muévelas antes de quitarlo.`, "conflicto");
      const paneles = [...j!.paneles.slice(0, a.paneles), ...Array.from({ length: Math.max(0, a.paneles - j!.paneles.length) }, () => panelVacio(w.config))];
      return { agenda: { jornadas: cambiar(js, { ...j!, ciudades: a.ciudades, publico: a.publico, paneles }) }, aviso: `Guardamos los cambios de ${j!.codigo}.`, cambio: `editó la jornada ${j!.codigo}: ${cuantas(a.paneles, "panel", "paneles")}` };
    }
    case "eliminar": {
      if (estadoDe(j!, w) !== "prog" || conNotas(c, j!.n)) return no("La jornada ya empezó o tiene notas: no se puede eliminar.", "conflicto");
      // Quien ya tiene un turno en otra jornada (no asistió a una anterior) no vuelve a la lista.
      const ids = enJornada(j!);
      return { agenda: { jornadas: js.filter((x) => x.n !== j!.n), sin: { ...agenda.sin, ...Object.fromEntries(ids.filter((id) => (c.turnos.get(id)?.length ?? 0) < 2).map((id) => [id, "quit" as const])) } }, aviso: `Eliminaste ${j!.codigo}. ${ids.length ? `${cuantas(ids.length, "persona quedó", "personas quedaron")} sin turno.` : ""}`.trim(), cambio: `eliminó la jornada ${j!.codigo}: ${ids.length} personas quedaron sin turno` };
    }
    case "llenar": {
      const gente = esperan(c, alcance), r = llenar(gente, js, w);
      if (!r.puestos) return no("No hay turnos libres en sus ciudades. Crea otra jornada.", "conflicto");
      const sin: Agenda["sin"] = sinClaves(agenda.sin, gente.map((p) => p.id));
      for (const id of r.sin) sin[id] = agenda.sin[id] ?? "lleno";
      return { agenda: { jornadas: r.jornadas, sin }, aviso: `${cuantas(r.puestos, "persona quedó", "personas quedaron")} en un turno libre de su ciudad.${r.sin.length ? ` ${cuantas(r.sin.length, "sigue", "siguen")} sin turno: crea otra jornada.` : ""}`, cambio: `llenó turnos libres con ${r.puestos} personas` };
    }
    case "mover": {
      const p = c.personas.get(a.id), t = ultimoTurno(c, a.id);
      if (!p || p.repetida || p.pais !== j!.pais || (t?.j.n ?? null) !== a.de) return no(YA_NO, "no_encontrado");
      const falto = t && filaEn(c, t, a.id).estado === "no";
      if (t && !falto) { const mal = noSale(c, t, a.id); if (mal) return no(mal, "conflicto"); }
      const l = libresDe(j!, w).find((x) => x.p === a.p && x.s === a.s);
      if (!l || (t?.j.n === j!.n && t.p === a.p && t.s === a.s)) return no("Ese turno ya no tiene lugar. Elige otro.", "conflicto");
      // Si no asistió, su turno anterior conserva la constancia.
      let lista = [...js];
      if (t && !falto) lista = cambiar(lista, conPanel(t.j, t.p, levantar(t.j.paneles[t.p]!, a.id, ahora)));
      const d = lista.find((x) => x.n === j!.n)!;
      lista = cambiar(lista, conPanel(d, a.p, sentar(d.paneles[a.p]!, a.s, a.id, ahora)));
      const destino = donde({ j: j!, p: a.p, s: a.s, hora: l.hora });
      return { agenda: { jornadas: lista, sin: sinClaves(agenda.sin, [a.id]) }, aviso: `${nombreDe(p)} quedó en ${destino}. Falta avisar el cambio desde Correos.`, cambio: `${falto ? "reprogramó" : t ? "movió" : "dio turno a"} la inscripción ${p.radicado}: ${destino}` };
    }
    case "quitar": {
      const t = ultimoTurno(c, a.id), p = c.personas.get(a.id);
      if (!t || !p || t.j.n !== j!.n) return no(YA_NO, "no_encontrado");
      const mal = noSale(c, t, a.id);
      if (mal) return no(mal, "conflicto");
      return { agenda: { jornadas: cambiar(js, conPanel(t.j, t.p, levantar(t.j.paneles[t.p]!, a.id, ahora))), sin: { ...agenda.sin, [a.id]: "quit" } }, aviso: `${nombreDe(p)} quedó sin turno.`, cambio: `quitó la inscripción ${p.radicado} del turno ${turnoDe(t.j, t.p, t.s)}` };
    }
    case "noReprogramar": {
      const x = sinTurno(c, alcance).find((y) => y.p.id === a.id && y.motivo === "falto");
      return x ? { agenda: { norepro: [...agenda.norepro, a.id] }, aviso: `${nombreDe(x.p)} ya no se va a reprogramar.`, cambio: `dejó sin entrevista la inscripción ${x.p.radicado}` } : no(YA_NO, "no_encontrado");
    }
    case "equipo": {
      const viejo = j!.paneles[a.p];
      if (!viejo) return no(YA_NO, "no_encontrado");
      if (j!.cerrada) return no("Las notas de esta jornada están cerradas.", "conflicto");
      const equipo = Object.fromEntries(PUESTOS.map((k) => [k, [...new Set(a.equipo[k])]])) as Panel["equipo"], ids = PUESTOS.flatMap((k) => equipo[k]), estaba = new Set(PUESTOS.flatMap((k) => viejo.equipo[k]));
      const retirado = ids.find((u) => !estaba.has(u) && !c.jurados.get(u)?.activo);
      if (retirado) return no(`${nombreJurado(c, retirado)} ya no tiene una cuenta activa de jurado.`);
      const mal = choques(j!, a.p, equipo, (u) => nombreJurado(c, u));
      if (mal.length) return no(mal.join(" "));
      const igual = PUESTOS.every((k) => equipo[k].join() === viejo.equipo[k].join());
      let p: Panel = { ...viejo, equipo, enlace: a.enlace, antes: [...viejo.antes, ...PUESTOS.flatMap((k) => viejo.equipo[k].filter((u) => !equipo[k].includes(u) && !viejo.antes.some((x) => x.u === u && x.p === k)).map((u) => ({ u, p: k })))] };
      // Si llega otra persona al puesto que cubría el Soporte, o ya no hay Soporte, cada quien vuelve a su tabla.
      if (p.sustituye && (!equipo.sop.length || equipo[p.sustituye].some((u) => !viejo.equipo[p.sustituye!].includes(u)))) delete p.sustituye;
      p = anotar(p, ahora, [...(igual ? [] : [{ tipo: "equipo" as const }]), ...(a.enlace === viejo.enlace ? [] : [{ tipo: "datos" as const }])]);
      return { agenda: { jornadas: cambiar(js, conPanel(j!, a.p, p)) }, aviso: `Guardamos el equipo del ${nombrePanel(a.p)} de ${j!.codigo}.`, cambio: `cambió el equipo o el enlace: ${j!.codigo}, ${nombrePanel(a.p)}` };
    }
    case "cerrar": {
      if (estadoDe(j!, w) !== "fin") return no(j!.cerrada ? "Las notas ya estaban cerradas." : "La jornada no ha terminado.", "conflicto");
      return { agenda: { jornadas: cambiar(js, { ...j!, cerrada: { en: ahora, por: actor.nombre } }) }, aviso: `Cerraste las notas de ${j!.codigo}.`, cambio: `cerró las notas de ${j!.codigo}` };
    }
    case "abrir": {
      if (!j!.cerrada) return no("Las notas ya estaban abiertas.", "conflicto");
      const abierta = { ...j! };
      delete abierta.cerrada;
      return { agenda: { jornadas: cambiar(js, abierta) }, aviso: `Las notas de ${j!.codigo} están abiertas otra vez.`, cambio: `abrió las notas de ${j!.codigo}` };
    }
  }
}
/** Por qué no puede salir de su turno. */
export function noSale(c: Contexto, t: Turno, id: string): string {
  return c.w.ahora >= inicioTurno(t) ? "Su turno ya empezó: no se puede cambiar." : conNotas(c, t.j.n, id) ? "Ya tiene notas en ese turno: no se puede cambiar." : "";
}
export function errorJornada(c: Pick<Contexto, "agenda" | "w" | "lugares">, alcance: Alcance, x: { pais: PaisSlug; dia: string; horario: Horario; ciudades: string[]; paneles: number }): string {
  const { config } = c.w, otra = c.agenda.jornadas?.find((j) => j.dia === x.dia && j.horario === x.horario);
  if (!alcance.paises.includes(x.pais)) return "No tienes ese país asignado.";
  if (x.ciudades.some((l) => !c.lugares.some((y) => y.id === l && y.pais === x.pais))) return "Esa ciudad no es del país de la jornada.";
  if (!config.dias.includes(x.dia)) return "Ese día no está en Configuración.";
  if (instanteDe(x.dia, x.horario === "m" ? config.m : config.t) <= c.w.ahora) return "Esa hora ya pasó. Elige otro día u otro horario.";
  return otra ? `Ese día ya está ${otra.codigo}, ${cuando(otra).split(", ")[1]}. Elige otro día u otro horario.` : "";
}
function configurar(c: Contexto, nueva: Config): Aplicado | Resultado {
  const { agenda, w } = c, vieja = w.config, f = c.fase, js = agenda.jornadas ?? [];
  if (f?.inicio && f.fin && nueva.dias.some((d) => !vieja.dias.includes(d) && (d < f.inicio! || d > f.fin!))) return no("Hay días por fuera de las fechas de la fase.");
  if (js.length && (["dur", "por", "tur", "des", "dmi"] as const).some((k) => nueva[k] !== vieja[k])) return no("Los turnos, su duración, el descanso y las personas por turno no cambian cuando ya hay jornadas.", "conflicto");
  const quitado = js.find((j) => !nueva.dias.includes(j.dia));
  if (quitado) return no(`El ${diaLargo(quitado.dia)} tiene la jornada ${quitado.codigo}: no se puede quitar.`, "conflicto");
  const preguntas = JSON.stringify(nueva.preguntas) !== JSON.stringify(vieja.preguntas);
  if (preguntas && c.leidas.some((n) => n.p1 || n.p2 || n.p3)) return no("Las preguntas no cambian después de la primera nota: todas las personas responden lo mismo.", "conflicto");
  // Lo que cambia en las jornadas que no han empezado también cambia en sus hojas.
  const jornadas = js.map((j) => {
    const hora = j.horario === "m" ? nueva.m : nueva.t;
    if (estadoDe(j, w) !== "prog" || (hora === j.hora && nueva.cit === vieja.cit && !preguntas)) return j;
    return { ...j, hora, paneles: j.paneles.map((p) => anotar(p, w.ahora, [{ tipo: "datos" }])) };
  });
  const movidas = jornadas.some((j, i) => j.hora !== js[i]!.hora);
  return { agenda: { config: nueva, ...(agenda.jornadas ? { jornadas } : {}) }, aviso: `Guardamos la configuración de las entrevistas.${movidas ? " Cambió la hora de jornadas ya creadas: avísalo desde Correos." : ""}`, cambio: `cambió la configuración${movidas ? " y la hora de jornadas ya creadas" : ""}` };
}

// ---------- Lo que necesitan los formularios ----------

/** Días, horarios ocupados y cuántas personas esperan en cada ciudad. */
export function paraCrear(c: Contexto, alcance: Alcance) {
  const espera: Record<string, number> = {}, { config, ahora } = c.w;
  for (const p of c.personas ? esperan(c, alcance) : []) { const k = `${p.lugar}|${p.egresado ? "bac" : "col"}`; espera[k] = (espera[k] ?? 0) + 1; }
  return {
    revision: c.agenda.revision, config, paises: [...alcance.paises], lugares: c.lugares.filter((l) => alcance.paises.includes(l.pais)), dias: config.dias.filter((d) => instanteDe(d, config.t) > ahora),
    ocupados: Object.fromEntries((c.agenda.jornadas ?? []).map((j) => [`${j.dia}${j.horario}`, j.codigo])), espera,
  };
}
/** Las jornadas con lugares libres, para mover a alguien. */
export function destinosDe(c: Contexto, alcance: Alcance) {
  const ciudad = ciudadDe(c);
  return misJornadas(c, alcance).flatMap((j) => {
    const libres = libresDe(j, c.w).map((l) => ({ ...l, lugar: lugarDe(c, j.paneles[l.p]!.turnos[l.s - 1]!) }));
    return libres.length ? [{ n: j.n, codigo: j.codigo, pais: j.pais, ciudades: j.ciudades, nombres: j.ciudades.map(ciudad), dia: j.dia, horario: j.horario, publico: j.publico, libres }] : [];
  });
}
/** De dónde son las personas de un turno. */
export function lugarDe(c: Pick<Contexto, "personas">, ids: readonly string[]): string {
  const l = [...new Set(ids.flatMap((id) => c.personas?.get(id)?.ciudad ?? []))];
  return l.length > 1 ? "Varias ciudades" : (l[0] ?? "");
}
/** Puestos sin señales mientras corre la jornada. Quien ya terminó su tabla puede cerrar la ventana. */
export function sinConexion(c: Contexto, j: Jornada, p: number): { puesto: Puesto; texto: string }[] {
  const { ahora } = c.w;
  if (estadoDe(j, c.w) !== "cur" || ahora < instanteDe(j.dia, j.hora) + MINUTOS_SIN_SENAL * 60_000) return [];
  return PUESTOS.flatMap((puesto) => {
    const s = c.senales.get(`${j.n}|${p}|${puesto}`), visto = s?.visto?.en.getTime();
    if (!j.paneles[p]!.equipo[puesto].length || s?.fin || (visto && ahora - visto < MINUTOS_SIN_SENAL * 60_000)) return [];
    return [{ puesto, texto: visto ? `Sin conexión desde las ${horaLegible(aLocal(visto, "col").slice(11, 16))}` : "No ha entrado" }];
  });
}
