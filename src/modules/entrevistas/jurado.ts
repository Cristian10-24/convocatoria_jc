// La tabla de cada jurado. Solo ve su panel: nombres, colegio, grado y sus propias notas. El correo y el celular van únicamente
// al Soporte. Nunca ve datos sensibles ni las notas de los demás.
import "server-only";
import { z } from "zod";
import { aLocal } from "@/shared/config/calendario";
import { abreEn, citaHora, conexionDe, descansoDe, estadoDe, finDe, puestoDe, tramos, turnoDe, type Mundo } from "./agenda";
import {
  configInicial, DISPONIBILIDADES, instanteDe, MAX_COMENTARIO, MINUTOS_SIN_SENAL, NOMBRE_PUESTO, nombreDe, nombrePanel, NOTA_MAXIMA, OPS_POR_ENVIO, PRINCIPALES, PUESTOS,
  type Agenda, type EstadoJornada, type Horario, type Jornada, type Panel, type Persona, type Pregunta, type Principal, type Publico, type Puesto,
} from "./config";
import { CAMPOS_NOTA, completa, notasDe, porCompletar, VACIOS, type Campo, type Valores } from "./notas";
import { guardarAgenda, guardarCasilla, leerAgenda, leerCambiosDe, leerNotas, leerSenales, marcarSenal } from "./repository";
import { ciudadDe, decidir, type Actor, type Fuente } from "./service";

const MIN = 60_000;
export type FuenteJurado = Pick<Fuente, "jurados" | "fase" | "lugares"> & { /** Solo estas personas. */ porIds(ids: string[]): Promise<Persona[]> };
const hoyEs = (ahora: number) => aLocal(ahora, "col").slice(0, 10);
async function leer(f: Pick<Fuente, "fase">, ahora: number): Promise<{ agenda: Agenda; w: Mundo }> {
  const [agenda, fase] = await Promise.all([leerAgenda(), f.fase()]);
  return { agenda, w: { config: agenda.config ?? configInicial(fase), ahora } };
}
type Lugar = { j: Jornada; p: number; panel: Panel; puesto: Puesto };
export function lugarDelJurado(j: Jornada, yo: string): Lugar | null {
  for (const [p, panel] of j.paneles.entries()) { const puesto = puestoDe(panel, yo); if (puesto) return { j, p, panel, puesto }; }
  return null;
}

export type MiJornada = { n: number; codigo: string; p: number; puesto: Puesto; dia: string; horario: Horario; de: string; a: string; ciudades: string[]; estado: EstadoJornada; hoy: boolean; abre: boolean; /** Quedó sin terminar otro día. */ atrasada: boolean; terminada: boolean };
/** Sus jornadas de hoy en adelante. Las de otro día siguen a la vista hasta que las termine o las cierren. */
export async function verMisJornadas(f: FuenteJurado, yo: string, ahora = Date.now()): Promise<{ jornadas: MiJornada[]; org: string; hoy: string }> {
  const [{ agenda, w }, lugares, senales] = await Promise.all([leer(f, ahora), f.lugares(), leerSenales()]), hoy = hoyEs(ahora), ciudad = ciudadDe({ lugares });
  const jornadas = (agenda.jornadas ?? []).flatMap((j): MiJornada[] => {
    const l = lugarDelJurado(j, yo), terminada = Boolean(l && senales.find((s) => s.jornada === j.n && s.panel === l.p && s.puesto === l.puesto)?.fin);
    if (!l || (j.dia < hoy && (j.cerrada || terminada))) return [];
    return [{ n: j.n, codigo: j.codigo, p: l.p, puesto: l.puesto, dia: j.dia, horario: j.horario, de: conexionDe(w.config, j.hora), a: finDe(w.config, j.hora), ciudades: j.ciudades.map(ciudad), estado: estadoDe(j, w), hoy: j.dia === hoy, abre: ahora >= abreEn(w.config, j), atrasada: j.dia < hoy, terminada }];
  });
  return { jornadas, org: agenda.jurados[yo]?.org ?? "", hoy };
}

export type PersonaTabla = { id: string; nombres: string; apellidos: string; colegio: string; grado: string; s: number; grupo: string; cita: string; nueva: boolean; /** Solo para el Soporte. */ correo?: string; celular?: string };
export type Choque = { id: string; persona: string; campo: Campo; /** Lo que hay guardado. */ hay: string | number; /** Lo que quiso poner. */ llego: string | number };
export type Tabla = {
  n: number; codigo: string; p: number; puesto: Puesto; dia: string; horario: Horario; publico: Publico; ciudades: string[]; enlace: string; org: string;
  preguntas: Pregunta[]; turnos: { s: number; hora: string; fin: string; desde: number; hasta: number }[]; descanso: { hora: string; fin: string; despues: number } | null; conexion: string; abreEn: number;
  estado: EstadoJornada; ahora: number; personas: PersonaTabla[];
  /** Mi tabla. Si el Soporte cubre otro puesto, sus tres notas son las de ese puesto. */
  notas: Record<string, Valores>; presencia: Record<string, Valores["pre"]>;
  /** A qué puesto van mis notas. */
  escribeEn: Puesto; /** Yo marco la asistencia. */ marcaAsistencia: boolean;
  cubierto: string | null; /** El puesto que el Soporte puede cubrir ahora. */ falta: { puesto: Principal; nombre: string; minutos: number | null } | null;
  terminada: number | null; choques: Choque[]; v: number; impresa: number | null; cambios: string[];
};
export async function verTabla(f: FuenteJurado, yo: string, n: number, ahora = Date.now()): Promise<Tabla | null> {
  const { agenda, w } = await leer(f, ahora), j = agenda.jornadas?.find((x) => x.n === n), l = j && lugarDelJurado(j, yo);
  if (!j || !l) return null;
  const { p, panel, puesto } = l, donde = { jornada: n, panel: p }, abierta = ahora >= abreEn(w.config, j);
  if (abierta) await marcarSenal({ ...donde, puesto }, { visto: { por: yo, en: new Date(ahora) } });
  const ids = panel.turnos.flat(), entraron = panel.cambios.filter((c) => c.tipo === "entra" && c.id);
  const [notas, senales, gente, lugares, jurados] = await Promise.all([leerNotas(donde), leerSenales(donde), f.porIds([...ids, ...panel.cambios.flatMap((c) => (c.id ? [c.id] : []))]), f.lugares(), f.jurados(PUESTOS.flatMap((k) => panel.equipo[k]))]);
  const de = new Map(gente.map((x) => [x.id, x])), ciudad = ciudadDe({ lugares }), T = tramos(w.config, j.hora), des = descansoDe(w.config, j.hora), escribeEn: Puesto = puesto === "sop" && panel.sustituye ? panel.sustituye : puesto, marcaAsistencia = puesto === "sop" || (puesto === "cap" && !panel.equipo.sop.length);
  const nota = (k: Puesto, id: string): Valores | undefined => notas.find((x) => x.puesto === k && x.persona === id), mia = senales.find((s) => s.puesto === puesto), impresa = mia?.impresa?.v ?? null;
  const mias = Object.fromEntries(ids.map((id) => {
    const a = nota(puesto, id) ?? VACIOS, b = escribeEn === puesto ? a : (nota(escribeEn, id) ?? VACIOS);
    return [id, { p1: b.p1, p2: b.p2, p3: b.p3, com: a.com, dis: a.dis, pre: a.pre }];
  }));
  return {
    n, codigo: j.codigo, p, puesto, dia: j.dia, horario: j.horario, publico: j.publico, ciudades: j.ciudades.map(ciudad), enlace: panel.enlace, org: agenda.jurados[yo]?.org ?? "",
    preguntas: w.config.preguntas, turnos: T.map((t) => ({ ...t, desde: instanteDe(j.dia, t.hora), hasta: instanteDe(j.dia, t.fin) })), descanso: des && { ...des, despues: w.config.des }, conexion: conexionDe(w.config, j.hora), abreEn: abreEn(w.config, j), estado: estadoDe(j, w), ahora,
    personas: panel.turnos.flatMap((t, i) => t.flatMap((id): PersonaTabla[] => {
      const x = de.get(id);
      return x ? [{ id, nombres: x.nombres, apellidos: x.apellidos, colegio: x.colegio, grado: x.grado, s: i + 1, grupo: turnoDe(j, p, i + 1), cita: citaHora(w.config, T[i]!.hora), nueva: impresa !== null && entraron.some((c) => c.id === id && c.v > impresa), ...(puesto === "sop" ? { correo: x.correo, celular: x.celular } : {}) }] : [];
    })),
    notas: mias, presencia: Object.fromEntries(ids.map((id) => [id, nota("sop", id)?.pre || nota("cap", id)?.pre || ""])), escribeEn, marcaAsistencia,
    cubierto: panel.sustituye && puesto !== "sop" && panel.sustituye === puesto ? NOMBRE_PUESTO.sop : null,
    falta: puesto === "sop" && !panel.sustituye && !j.cerrada ? sinSenal(j, panel, senales, jurados, ahora) : null,
    terminada: mia?.fin?.en.getTime() ?? null, v: panel.v, impresa,
    choques: notas.filter((x) => x.puesto === escribeEn || x.puesto === puesto).flatMap((x) => x.pendientes.filter((c) => c.por === yo && c.pendiente === "distinta" && ids.includes(x.persona)).map((c) => ({ id: c.id, persona: x.persona, campo: c.campo, hay: x[c.campo], llego: c.a }))),
    cambios: impresa === null || impresa >= panel.v ? [] : textoCambios(panel, impresa, j, p, (id) => { const x = de.get(id); return x ? nombreDe(x) : "Una persona"; }),
  };
}
/** Qué cambió en la hoja desde esa versión. */
export function textoCambios(panel: Panel, desde: number, j: Pick<Jornada, "n">, p: number, nombre: (id: string) => string): string[] {
  const l = panel.cambios.filter((c) => c.v > desde), textos = l.flatMap((c) => (c.id && c.s ? [`${nombre(c.id)} ${c.tipo === "entra" ? "entró al" : "salió del"} turno ${turnoDe(j, p, c.s)}.`] : []));
  if (l.some((c) => c.tipo === "equipo")) textos.push("Cambió el equipo del panel.");
  if (l.some((c) => c.tipo === "datos")) textos.push("Cambiaron las horas, el enlace o las preguntas.");
  return textos;
}
function sinSenal(j: Jornada, panel: Panel, senales: { puesto: Puesto; visto?: { en: Date }; fin?: object }[], jurados: { id: string; nombre: string }[], ahora: number): Tabla["falta"] {
  if (ahora < instanteDe(j.dia, j.hora)) return null;
  for (const k of PRINCIPALES) {
    const s = senales.find((x) => x.puesto === k), minutos = s?.visto ? Math.floor((ahora - s.visto.en.getTime()) / MIN) : null;
    const falta = !panel.equipo[k].length || (!s?.fin && (minutos === null ? ahora >= instanteDe(j.dia, j.hora) + MINUTOS_SIN_SENAL * MIN : minutos >= MINUTOS_SIN_SENAL));
    if (falta) return { puesto: k, minutos, nombre: panel.equipo[k].map((u) => jurados.find((x) => x.id === u)?.nombre ?? "").filter(Boolean).join(" y ") };
  }
  return null;
}

export type MiCambio = { id: string; persona: string; campo: Campo; de: string | number; a: string | number; en: number };
export async function misCambios(f: FuenteJurado, yo: string, n: number): Promise<MiCambio[] | null> {
  const j = (await leerAgenda()).jornadas?.find((x) => x.n === n), l = j && lugarDelJurado(j, yo);
  if (!l) return null;
  const listas = await Promise.all([l.puesto, ...(l.puesto === "sop" && l.panel.sustituye ? [l.panel.sustituye] : [])].map((puesto) => leerCambiosDe({ jornada: n, panel: l.p, puesto }, yo, 60)));
  return listas.flat().filter((c) => !c.pendiente).sort((a, b) => b.en.getTime() - a.en.getTime()).slice(0, 60).map((c) => ({ id: c.id, persona: c.persona, campo: c.campo, de: c.de, a: c.a, en: c.en.getTime() }));
}

// ---------- Lo que envía el jurado ----------

const Persona24 = z.string().regex(/^[0-9a-f]{24}$/), Valor = z.union([z.number().int().min(0).max(NOTA_MAXIMA), z.string().max(MAX_COMENTARIO)]);
const Op = z.object({ id: z.string().regex(/^[\w-]{8,60}$/), persona: Persona24, puesto: z.enum(PUESTOS), campo: z.enum([...CAMPOS_NOTA, "com", "dis", "pre"]), valor: Valor, base: Valor, en: z.number().int().positive() }).strict()
  .refine((o) => ((CAMPOS_NOTA as readonly string[]).includes(o.campo) ? typeof o.valor === "number" && typeof o.base === "number" : typeof o.valor === "string" && typeof o.base === "string"), "Ese valor no es de esa casilla.")
  .refine((o) => o.campo !== "dis" || (o.puesto === "cap" && ["", ...DISPONIBILIDADES].includes(String(o.valor))), "Elige una de las opciones.")
  .refine((o) => o.campo !== "pre" || ((o.puesto === "sop" || o.puesto === "cap") && ["", "si", "no"].includes(String(o.valor))), "Elige una de las opciones.");
export type Op = z.infer<typeof Op>;
export const AccionJurado = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("notas"), ops: z.array(Op).min(1).max(OPS_POR_ENVIO) }).strict(),
  z.object({ accion: z.literal("terminar") }).strict(), z.object({ accion: z.literal("seguir") }).strict(),
  z.object({ accion: z.literal("sustituir"), puesto: z.enum(PRINCIPALES) }).strict(), z.object({ accion: z.literal("devolver") }).strict(),
  z.object({ accion: z.literal("imprimi"), v: z.number().int().positive() }).strict(),
  /** Una nota mía que no se aplicó porque la casilla ya decía otra cosa. */
  z.object({ accion: z.literal("decidir"), persona: Persona24, puesto: z.enum(PUESTOS), id: z.string().max(60), usar: z.boolean() }).strict(),
]);
export type AccionJurado = z.infer<typeof AccionJurado>;
export type OpHecha = { id: string; queda: "guardada" | "distinta" | "revisar" | "no" };
export type HechoJurado = { ok: true; ops?: OpHecha[]; /** Para la auditoría. Las notas llevan su propio registro. */ cambio?: string } | { ok: false; error: "conflicto" | "no_encontrado" | "datos"; mensaje: string };
const no = (mensaje: string, error: "conflicto" | "no_encontrado" | "datos" = "conflicto"): HechoJurado => ({ ok: false, error, mensaje });

export async function hacerJurado(f: FuenteJurado, yo: Actor, n: number, a: AccionJurado, ahora = Date.now()): Promise<HechoJurado> {
  const { agenda, w } = await leer(f, ahora), j = agenda.jornadas?.find((x) => x.n === n), l = j && lugarDelJurado(j, yo.id), en = new Date(ahora);
  if (!j) return no("Esa jornada ya no existe.", "no_encontrado");
  if (a.accion === "notas") return ahora < abreEn(w.config, j) ? no("La tabla se abre cuando se conecta el equipo.") : { ok: true, ops: await guardarOps(j, l ?? null, yo, a.ops, ahora) };
  if (!l) return no("Ya no estás en el equipo de esta jornada.", "no_encontrado");
  const { p, panel, puesto } = l, mio = { jornada: n, panel: p, puesto }, donde = `${j.codigo}, ${nombrePanel(p)}, ${NOMBRE_PUESTO[puesto]}`;
  if (a.accion === "imprimi") { await marcarSenal(mio, { impresa: { v: Math.min(a.v, panel.v), en } }); return { ok: true }; }
  if (a.accion === "decidir") {
    const leidas = await leerNotas({ jornada: n, panel: p, persona: a.persona }), c = leidas.find((x) => x.puesto === a.puesto)?.pendientes.find((x) => x.id === a.id);
    if (j.cerrada) return no("Las notas de esta jornada están cerradas.");
    if (!c || c.por !== yo.id || c.pendiente !== "distinta" || (a.puesto !== puesto && !(puesto === "sop" && panel.sustituye === a.puesto))) return no("Eso ya se resolvió.", "no_encontrado");
    return (await decidir(leidas, { jornada: n, panel: p, persona: a.persona, puesto: a.puesto }, a.id, a.usar, yo, en)) ? { ok: true } : no("Eso ya se resolvió.");
  }
  if (j.cerrada) return no("Las notas de esta jornada están cerradas.");
  if (a.accion === "seguir") { await marcarSenal(mio, {}, true); return { ok: true, cambio: `siguió editando su tabla: ${donde}` }; }
  if (a.accion === "terminar") {
    const t = (await verTabla(f, yo.id, n, ahora))!, faltan = porCompletar(t).length;
    if (ahora < t.turnos[0]!.desde) return no("Todavía no empiezan las entrevistas.");
    if (faltan) return no(`${faltan === 1 ? "Falta 1 persona" : `Faltan ${faltan} personas`} por completar.`);
    await marcarSenal(mio, { fin: { por: yo.id, en } });
    return { ok: true, cambio: `terminó su tabla: ${donde}` };
  }
  // Cubrir un puesto cambia la agenda. Si otra persona la cambió en ese instante, se vuelve a leer y se intenta otra vez.
  if (puesto !== "sop") return no("Solo el Soporte puede calificar en lugar de otra persona.");
  for (let intento = 0; intento < 5; intento++) {
    const actual = await leerAgenda(), jo = actual.jornadas?.find((x) => x.n === n), pa = jo?.paneles[p];
    if (!jo || !pa || jo.cerrada || !pa.equipo.sop.includes(yo.id)) return no("La jornada cambió. Recarga la página.");
    let nuevo: Panel;
    if (a.accion === "devolver") { if (!pa.sustituye) return { ok: true }; nuevo = { ...pa }; delete nuevo.sustituye; }
    else {
      if (pa.sustituye) return pa.sustituye === a.puesto ? { ok: true } : no(`El Soporte ya califica en lugar de ${NOMBRE_PUESTO[pa.sustituye]}.`);
      if (sinSenal(jo, pa, (await leerSenales({ jornada: n, panel: p })), [], ahora)?.puesto !== a.puesto) return no(`${NOMBRE_PUESTO[a.puesto]} ya volvió a conectarse.`);
      nuevo = { ...pa, sustituye: a.puesto };
    }
    if (!(await guardarAgenda({ ...actual, jornadas: actual.jornadas!.map((x) => (x.n === n ? { ...x, paneles: x.paneles.map((y, i) => (i === p ? nuevo : y)) } : x)) }, yo.nombre, en))) continue;
    if (a.accion === "sustituir") await copiarRespaldo(n, p, a.puesto, yo, en);
    return { ok: true, cambio: `${a.accion === "sustituir" ? `empezó a calificar en lugar de ${NOMBRE_PUESTO[a.puesto]}` : "devolvió la tabla que cubría"}: ${donde}` };
  }
  return no("Alguien más está cambiando la agenda. Inténtalo otra vez.");
}
/** Las notas completas que el Soporte ya tenía pasan a las casillas vacías del puesto que cubre. */
async function copiarRespaldo(jornada: number, panel: number, puesto: Principal, yo: Actor, en: Date): Promise<void> {
  const notas = await leerNotas({ jornada, panel });
  for (const s of notas) {
    if (s.puesto !== "sop" || !completa(s)) continue;
    const otras = notas.find((x) => x.puesto === puesto && x.persona === s.persona);
    if (notasDe(otras).some(Boolean)) continue;
    for (const k of CAMPOS_NOTA) await guardarCasilla({ jornada, panel, persona: s.persona, puesto }, { id: `sop-${s.persona}-${k}-${en.getTime()}`, campo: k, de: 0, a: s[k], por: yo.id, nombre: yo.nombre, en });
  }
}
async function guardarOps(j: Jornada, l: Lugar | null, yo: Actor, ops: Op[], ahora: number): Promise<OpHecha[]> {
  const hechas: OpHecha[] = [];
  // En orden: si en la misma casilla hay dos cambios, el segundo parte del primero.
  for (const o of ops) {
    const mio = l && j.paneles[l.p]!.turnos.some((t) => t.includes(o.persona)) ? l : null, antes = j.paneles.flatMap((panel, p) => (panel.antes.some((x) => x.u === yo.id && x.p === o.puesto) || (l?.p === p && panel.salieron.includes(o.persona)) ? [{ p, panel }] : [])).find(({ panel }) => panel.turnos.flat().includes(o.persona) || panel.salieron.includes(o.persona));
    const propio = mio && (o.puesto === mio.puesto || (mio.puesto === "sop" && mio.panel.sustituye === o.puesto)) && permitido(o, mio);
    // El Soporte devolvió la tabla, o el cambio se hizo mientras cubría a otro: queda para revisar.
    const cubria = mio && mio.puesto === "sop" && o.puesto !== "sop" && (CAMPOS_NOTA as readonly string[]).includes(o.campo) ? { p: mio.p } : mio && o.puesto === mio.puesto ? { p: mio.p } : null, p = propio ? mio.p : (antes?.p ?? cubria?.p);
    if (p === undefined) { hechas.push({ id: o.id, queda: "no" }); continue; }
    const r = await guardarCasilla({ jornada: j.n, panel: p, persona: o.persona, puesto: o.puesto }, { id: o.id, campo: o.campo, de: o.base, a: o.valor, por: yo.id, nombre: yo.nombre, en: new Date(Math.min(o.en, ahora)) }, j.cerrada ? "cerrada" : propio ? undefined : "ajena");
    hechas.push({ id: o.id, queda: r.queda === "guardada" ? "guardada" : propio && !j.cerrada ? "distinta" : "revisar" });
  }
  return hechas;
}
/** La disponibilidad la anota el Capitán. La asistencia, el Soporte o, si no hay, el Capitán. */
const permitido = (o: Op, l: Lugar): boolean => (o.campo === "dis" ? o.puesto === "cap" && l.puesto === "cap" : o.campo === "pre" ? o.puesto === l.puesto && (l.puesto === "sop" || (l.puesto === "cap" && !l.panel.equipo.sop.length)) : o.campo === "com" ? o.puesto === l.puesto : true);
