// Fase 2: seguimiento, revisión de respuestas, regla, simulación, decisiones a mano y confirmación. Simular no cambia a nadie
// de fase: eso solo lo hace confirmar. La regla vale para los cuatro países; cada quien ve las cifras de los suyos.
import "server-only";
import { ObjectId } from "mongodb";
import { plazoFase } from "@/shared/config/fases";
import { esPais, PAISES, type PaisSlug } from "@/shared/config/paises";
import { leerCargas, type Importacion } from "../cargas";
import { ultimaDescarga } from "../accesos/repository";
import { enFase, pasarAFase } from "../participantes";
import type { Actor, Alcance, Inscripciones, Lugar, Persona, Personas } from "../tipos";
import { leerAvance, puntajes, type Avance } from "./avance";
import { ESTADO_CORREO, type Dias, type Momento, quedan } from "./config";
import { conAcceso, enLaFase } from "./envio";
import {
  borrarResultados2, cambiarFase2, decision, decisionesVigentes2, anotarDatos, estaConfirmada, guardarResultados2, leerFase2, leerResultados2, terminarConfirmacion2,
  type Conteo, type Decision, type Fase2, type Resultado2, type Simulacion,
} from "./estado";
import type { EstadoAvance, EstadoValor, FiltrosFase2 } from "./filtros";
import { momentoActual } from "./momento";
import { evaluar, minimoDe, MOTIVOS, textoMotivos, type Motivo, type Regla } from "./regla";
import { contarEnvios, leerCorreo, leerRespuestas } from "./repository";
import { guardarRevision, valoraciones, type Valoracion } from "./valoraciones";
import { plano } from "./revisar";

export type Fuentes = { inscripciones: Inscripciones; personas: Personas };
type Fallo<E extends string> = { ok: false; error: E; mensaje?: string };
export const TAM_PAGINA_FASE2 = 50;
export const MIN_MOTIVO2 = 10;

const cubreTodo = (a: Alcance): boolean => PAISES.every((p) => a.paises.includes(p));
/** Con qué se calcula una simulación: resultados y valoraciones (`datos`), respuestas enviadas, quiénes están en la fase y repetidas. */
const huellaDe = async (f: Fase2, { inscripciones }: Fuentes): Promise<string> => JSON.stringify([f.datos, await contarEnvios(), (await enFase(2)).length, (await inscripciones.estado()).huella]);

export const estadoAvance = (a: Pick<Avance, "puntos" | "respondio">): EstadoAvance =>
  a.puntos !== null && a.respondio !== null ? "completo" : a.puntos !== null ? "preguntas" : a.respondio !== null ? "prueba" : "dos";
export const estadoValor = (a: Pick<Avance, "respondio" | "valoracion">): EstadoValor => (a.respondio === null ? "sin" : !a.valoracion ? "por" : a.valoracion.cumple ? "si" : "no");

// ---------- Estado de la fase ----------

export type Viejo = "regla" | "datos" | null;
export type VistaFase2Panel = {
  revision: number; version: number; regla: Regla | null; estimado: Record<string, number>; lugares: Lugar[];
  dias: Dias; momento: Momento; cierraEn: number; quedan: string; confirmada: { por: string; en: number; lista: boolean } | null;
  viejo: Viejo; versionSimulada: number | null; todosLosPaises: boolean;
  /** Personas que solo salen porque nadie ha revisado sus respuestas. */
  pendientes: number;
};
export async function verFase2Panel(fuentes: Fuentes, alcance: Alcance, ahora = Date.now()): Promise<{ vista: VistaFase2Panel; fase: Fase2 }> {
  const [fase, { dias, momento }] = await Promise.all([leerFase2(), momentoActual(ahora)]);
  const s = fase.simulacion, c = fase.confirmada;
  const viejo: Viejo = !s || c ? null : s.version !== fase.version ? "regla" : s.huella !== (await huellaDe(fase, fuentes)) ? "datos" : null;
  return {
    fase,
    vista: {
      revision: fase.revision, version: fase.version, regla: fase.regla, estimado: fase.estimado, lugares: (await fuentes.inscripciones.lugares()).filter((l) => alcance.paises.includes(l.pais)),
      dias, momento, cierraEn: plazoFase(dias)!.cierraEn, quedan: quedan(dias, ahora), confirmada: c ? { por: c.por, en: c.en.getTime(), lista: c.lista } : null, viejo, versionSimulada: s?.version ?? null,
      todosLosPaises: cubreTodo(alcance), pendientes: s && !c ? (await conDecisiones(fase, alcance)).filter(sinRevisar).length : 0,
    },
  };
}

// ---------- Los tres procesos de ida y vuelta ----------

export type UltimaCarga = { id: string; archivo: string; por: string; en: number; personas: number };
const corta = (l: Importacion[]): UltimaCarga | null => {
  const i = l.find((x) => x.estado === "aplicada");
  return i ? { id: i._id.toHexString(), archivo: i.archivo, por: i.por, en: i.creadoEn.getTime(), personas: i.personas } : null;
};
export const ultimaCarga = async (tipo: "resultados" | "valoraciones"): Promise<UltimaCarga | null> => corta(await leerCargas(tipo));

// ---------- Listas ----------

type Lista<T> = { filas: T[]; cuenta: number; enFase: number; pagina: number; paginas: number };
function paginar<T>(lista: T[], enFase: number, f: FiltrosFase2): Lista<T> {
  const paginas = Math.max(1, Math.ceil(lista.length / TAM_PAGINA_FASE2)), pagina = Math.min(f.pagina, paginas);
  return { filas: lista.slice((pagina - 1) * TAM_PAGINA_FASE2, pagina * TAM_PAGINA_FASE2), cuenta: lista.length, enFase, pagina, paginas };
}
const nombreDe = (p: Pick<Persona, "nombres" | "apellidos">) => `${p.nombres} ${p.apellidos}`.trim();
function coincide(p: Persona, f: FiltrosFase2): boolean {
  const palabras = plano(f.q ?? "").split(/\s+/).filter(Boolean), texto = plano(`${nombreDe(p)} ${p.radicado}`);
  return (!f.pais || p.pais === f.pais) && (!f.ciudad || p.lugar === f.ciudad) && palabras.every((w) => texto.includes(w));
}
const contar = <K extends string>(lista: K[]) => lista.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {} as Partial<Record<K, number>>);

type Quien = { id: string; nombre: string; radicado: string; pais: PaisSlug; ciudad: string };
const quienDe = (p: Persona): Quien => ({ id: p.id, nombre: nombreDe(p), radicado: p.radicado, pais: p.pais, ciudad: p.ciudad });

export type FilaSeguimiento = Quien & { puntos: number | null; respondio: boolean; valor: EstadoValor; estado: EstadoAvance; correoFallido: boolean };
export async function listarSeguimiento({ personas }: Fuentes, alcance: Alcance, f: FiltrosFase2) {
  const todas = await leerAvance(personas, alcance);
  const lista = todas.filter((a) => coincide(a.p, f) && (!f.avance || estadoAvance(a) === f.avance) && (!f.correo || (f.correo === "fallido" ? a.correo === "fallido" : a.comparte)));
  const l = paginar(lista, todas.length, f);
  return {
    ...l, cifras: contar(todas.map(estadoAvance)), correosFallidos: todas.filter((a) => a.correo === "fallido").length, ultima: await ultimaCarga("resultados"),
    filas: l.filas.map((a): FilaSeguimiento => ({ ...quienDe(a.p), puntos: a.puntos, respondio: a.respondio !== null, valor: estadoValor(a), estado: estadoAvance(a), correoFallido: a.correo === "fallido" })),
  };
}

export type FilaPregunta = Quien & { valor: EstadoValor; valoracion: Valoracion | null };
export async function listarPreguntas({ personas }: Fuentes, alcance: Alcance, f: FiltrosFase2) {
  const todas = await leerAvance(personas, alcance);
  const lista = todas.filter((a) => coincide(a.p, f) && (!f.valor || estadoValor(a) === f.valor) && (!f.via || a.valoracion?.via === f.via));
  const l = paginar(lista, todas.length, f), [ultima, descarga] = await Promise.all([ultimaCarga("valoraciones"), ultimaDescarga("respuestas")]);
  return {
    ...l, cifras: contar(todas.map(estadoValor)), ultima, descarga: descarga ? { en: descarga.creadoEn.getTime(), personas: descarga.personas, por: descarga.por } : null,
    /** La primera persona por revisar. */
    primera: todas.find((a) => estadoValor(a) === "por")?.p.id ?? null,
    filas: l.filas.map((a): FilaPregunta => ({ ...quienDe(a.p), valor: estadoValor(a), valoracion: a.valoracion })),
  };
}
/** La siguiente persona con respuestas sin revisar, después de `id` en la lista. null: no queda nadie más. */
export async function siguienteSinRevisar(fuente: Personas, alcance: Alcance, id: string): Promise<{ id: string; quedan: number } | null> {
  const todas = await leerAvance(fuente, alcance), i = todas.findIndex((a) => a.p.id === id);
  const por = [...todas.slice(i + 1), ...todas.slice(0, Math.max(0, i))].filter((a) => estadoValor(a) === "por");
  return por.length ? { id: por[0]!.p.id, quedan: por.length } : null;
}

// ---------- Una persona ----------

export type DetalleFase2 = Quien & {
  menor: boolean; puntos: number | null; correo: { nombre: string; clase: string } | null; estado: EstadoAvance;
  respuestas: { pregunta: string; texto: string }[] | null; respondio: number | null; valoracion: Valoracion | null;
  /** Solo si ya se simuló. */
  resultado: { pasa: boolean; sistema: boolean; motivo: string; mano: { motivo: string; por: string; en: number } | null } | null;
};
export async function verPersonaFase2({ personas }: Fuentes, alcance: Alcance, id: string, hoy = new Date()): Promise<DetalleFase2 | null> {
  const p = await enLaFase(personas, id);
  if (!p || !alcance.paises.includes(p.pais)) return null;
  const [fase, puntos, resp, valor, acceso, registro] = await Promise.all([leerFase2(), puntajes(id), leerRespuestas([id]), valoraciones(id), conAcceso(personas, id), leerCorreo(id)]);
  const r = resp.get(id), respondio = r?.enviadasEn?.getTime() ?? null, puntaje = puntos.get(id)?.puntos ?? null;
  const mio = fase.simulacion ? (await conDecisiones(fase, alcance)).find((x) => x.inscripcion === id) : undefined;
  const adulto = new Date(hoy); adulto.setFullYear(adulto.getFullYear() - 18);
  const envio = !acceso ? null : !registro || !registro.importacion.equals(acceso.importacion) || registro.estado === "enviando" ? "por" : registro.estado;
  return {
    ...quienDe(p), menor: p.fechaNacimiento > adulto.toISOString().slice(0, 10), puntos: puntaje, respondio, estado: estadoAvance({ puntos: puntaje, respondio }), correo: envio ? ESTADO_CORREO[envio] : null,
    respuestas: r?.respuestas ? [r.respuestas.a, r.respuestas.b].map((texto, i) => ({ pregunta: r.preguntas?.[i] ?? `Pregunta ${i + 1}`, texto })) : null,
    valoracion: respondio === null ? null : (valor.get(id) ?? null),
    resultado: mio ? { pasa: mio.queda, sistema: mio.pasa, motivo: textoMotivos(mio.motivos, minimoDe(fase.simulacion!.regla, mio.lugar)), mano: mio.mano ? { motivo: mio.mano.motivo, por: mio.mano.por, en: mio.mano.en.getTime() } : null } : null,
  };
}

/** Marca a mano si las respuestas de una persona cumplen. */
export async function revisarPersona({ personas }: Fuentes, alcance: Alcance, actor: Actor, d: { inscripcion: string; cumple: boolean; motivo: string }, ahora = new Date()): Promise<{ ok: true; radicado: string } | Fallo<"no_encontrado" | "confirmada" | "sin_respuestas">> {
  const p = await enLaFase(personas, d.inscripcion);
  if (!p || !alcance.paises.includes(p.pais)) return { ok: false, error: "no_encontrado" };
  if (!(await leerRespuestas([p.id])).has(p.id)) return { ok: false, error: "sin_respuestas" };
  if (await estaConfirmada()) return { ok: false, error: "confirmada" };
  const deshacer = await guardarRevision(p.id, { cumple: d.cumple, motivo: d.cumple ? "" : d.motivo.trim() }, actor, ahora);
  if (await anotarDatos()) return { ok: true, radicado: p.radicado };
  await deshacer();
  return { ok: false, error: "confirmada" };
}

// ---------- Regla ----------

export async function guardarRegla({ inscripciones }: Fuentes, alcance: Alcance, actor: Actor, revision: number, nueva: { regla: Regla; estimado: Record<string, number> }, ahora = new Date()): Promise<{ ok: true; version: number; cambio: boolean } | Fallo<"conflicto" | "confirmada">> {
  const f = await leerFase2();
  if (f.confirmada) return { ok: false, error: "confirmada" };
  if (f.revision !== revision) return { ok: false, error: "conflicto" };
  // Lo de un país que la persona no ve se conserva: su pantalla no lo recibió.
  const conocidos = new Set((await inscripciones.lugares()).map((l) => l.id)), visible = (l: string) => { const p = l.split("|")[0]!; return esPais(p) && alcance.paises.includes(p); };
  const mezclar = (antes: Record<string, number>, ahoraV: Record<string, number>, sirve: (v: number) => boolean) =>
    Object.fromEntries([...Object.entries(antes).filter(([l]) => !visible(l)), ...Object.entries(ahoraV).filter(([l, v]) => conocidos.has(l) && visible(l) && sirve(v))].sort(([a], [b]) => (a < b ? -1 : 1)));
  const regla: Regla = { minimo: nueva.regla.minimo, cumplir: nueva.regla.cumplir, ciudades: mezclar(f.regla?.ciudades ?? {}, nueva.regla.ciudades, (v) => v !== nueva.regla.minimo) };
  const estimado = mezclar(f.estimado, nueva.estimado, (v) => v > 0);
  const cambio = JSON.stringify(regla) !== JSON.stringify(f.regla && { minimo: f.regla.minimo, cumplir: f.regla.cumplir, ciudades: f.regla.ciudades });
  const version = f.version + (cambio ? 1 : 0);
  const ok = await cambiarFase2(revision, cambio ? { regla, estimado, version } : { estimado }, cambio ? { historial: { version, por: actor.nombre, usuarioId: actor.id, en: ahora, regla } } : {});
  return ok ? { ok: true, version, cambio } : { ok: false, error: "conflicto" };
}

// ---------- Simulación ----------

export async function simularFase2(fuentes: Fuentes, actor: Actor, revision: number, ahora = new Date()): Promise<{ ok: true; total: number; pasan: number; version: number } | Fallo<"conflicto" | "confirmada" | "datos">> {
  const f = await leerFase2(), { regla } = f;
  if (f.confirmada) return { ok: false, error: "confirmada" };
  if (f.revision !== revision) return { ok: false, error: "conflicto" };
  if (!regla) return { ok: false, error: "datos", mensaje: "Primero define quiénes pasan a entrevista." };
  // La huella va primero: si algo cambia mientras se calcula, la simulación queda marcada como vieja.
  const huella = await huellaDe(f, fuentes), todas = await leerAvance(fuentes.personas, { paises: PAISES });
  const id = new ObjectId(), lugares: Record<string, Conteo> = {}, motivos: Simulacion["motivos"] = {};
  const lista = todas.map((a): Resultado2 => {
    const e = evaluar(regla, { lugar: a.p.lugar, puntos: a.puntos, respondio: a.respondio !== null, cumple: a.valoracion?.cumple ?? null });
    const c = (lugares[a.p.lugar] ??= { total: 0, completos: 0, pasan: 0 }), m = (motivos[a.p.lugar] ??= {});
    c.total++; c.completos += Number(e.completa); c.pasan += Number(e.pasa);
    for (const x of e.motivos) m[x] = (m[x] ?? 0) + 1;
    return { inscripcion: a.p.id, pais: a.p.pais, lugar: a.p.lugar, puntos: a.puntos, ...e };
  });
  const simulacion: Simulacion = { id, version: f.version, regla, huella, por: actor.nombre, en: ahora, lugares, motivos };
  let guardo = false;
  try {
    if (lista.length) await guardarResultados2(id, lista);
    guardo = await cambiarFase2(revision, { simulacion, ...(f.simulacion ? { anterior: f.simulacion } : {}) });
  } finally {
    if (!guardo) await borrarResultados2(id);
  }
  if (!guardo) return { ok: false, error: "conflicto" };
  if (f.simulacion) await borrarResultados2(f.simulacion.id);
  return { ok: true, total: lista.length, pasan: lista.filter((r) => r.pasa).length, version: f.version };
}

export type Linea2 = { id: string; nombre: string; ahora: Conteo; antes: Conteo | null; estimado: number; minimo: number | null };
export type Resumen2 = {
  en: number; por: string; version: number; anterior: number | null; regla: Regla; todo: Linea2;
  paises: (Linea2 & { pais: PaisSlug; ciudades: Linea2[] })[];
  motivos: { id: Motivo; cuantos: number; antes: number | null }[]; aMano: number;
};
export function resumirFase2(f: Fase2, lugares: Lugar[], aMano: number): Resumen2 | null {
  const s = f.simulacion, a = f.anterior;
  if (!s) return null;
  const sumar = (x: Simulacion, L: Lugar[]): Conteo => L.reduce((t, l) => { const c = x.lugares[l.id]; return c ? { total: t.total + c.total, completos: t.completos + c.completos, pasan: t.pasan + c.pasan } : t; }, { total: 0, completos: 0, pasan: 0 });
  const linea = (id: string, nombre: string, L: Lugar[], minimo: number | null = null): Linea2 => ({ id, nombre, ahora: sumar(s, L), antes: a ? sumar(a, L) : null, estimado: L.reduce((t, l) => t + (f.estimado[l.id] ?? 0), 0), minimo });
  const porMotivo = (x: Simulacion, m: Motivo) => lugares.reduce((t, l) => t + (x.motivos[l.id]?.[m] ?? 0), 0);
  return {
    en: s.en.getTime(), por: s.por, version: s.version, anterior: a?.version ?? null, regla: s.regla, todo: linea("", "Todos", lugares), aMano,
    paises: PAISES.flatMap((pais) => {
      const L = lugares.filter((l) => l.pais === pais), p = linea(pais, "", L);
      return p.ahora.total ? [{ ...p, pais, ciudades: L.map((l) => linea(l.id, l.nombre, [l], minimoDe(s.regla, l.id))).filter((c) => c.ahora.total || c.estimado) }] : [];
    }),
    motivos: MOTIVOS.filter((m) => s.regla.cumplir || (m !== "nota" && m !== "sin_revisar")).map((id) => ({ id, cuantos: porMotivo(s, id), antes: a ? porMotivo(a, id) : null })),
  };
}

// ---------- Resultado ----------

type ConDecision = Resultado2 & { mano: Decision | undefined; queda: boolean };
export async function conDecisiones(f: Fase2, alcance: Alcance): Promise<ConDecision[]> {
  if (!f.simulacion) return [];
  const manos = decisionesVigentes2(f);
  return (await leerResultados2(f.simulacion.id, alcance.paises)).map((r) => { const mano = manos.get(r.inscripcion); return { ...r, mano, queda: mano ? mano.pasa : r.pasa }; });
}
export const sinRevisar = (r: ConDecision) => !r.mano && r.motivos.length === 1 && r.motivos[0] === "sin_revisar";
export const contarDecisiones2 = async (f: Fase2, alcance: Alcance): Promise<number> => (await conDecisiones(f, alcance)).filter((r) => r.mano).length;

const cumpleFiltros = (r: ConDecision, f: FiltrosFase2) =>
  (!f.pais || r.pais === f.pais) && (!f.ciudad || r.lugar === f.ciudad) && (!f.decision || (f.decision === "si") === r.queda) && (!f.motivo || r.motivos.includes(f.motivo)) && (!f.mano || Boolean(r.mano));
async function filtrar({ inscripciones }: Fuentes, lista: ConDecision[], f: FiltrosFase2): Promise<ConDecision[]> {
  const halladas = f.q ? await inscripciones.buscar(f.q) : null;
  return lista.filter((r) => cumpleFiltros(r, f) && (!halladas || halladas.has(r.inscripcion)))
    .sort((a, b) => Number(b.queda) - Number(a.queda) || (b.puntos ?? -1) - (a.puntos ?? -1) || (a.inscripcion < b.inscripcion ? -1 : 1));
}
const valorDe = (r: Resultado2): EstadoValor => (r.motivos.includes("preguntas") ? "sin" : r.motivos.includes("nota") ? "no" : r.motivos.includes("sin_revisar") ? "por" : "si");

export type FilaResultado2 = Quien & { puntos: number | null; /** null: la regla no usa la valoración. */ valor: EstadoValor | null; pasa: boolean; aMano: boolean; motivo: string };
export type Confirmable2 = { total: number; pasan: number; aMano: number; estimado: number; paises: { pais: PaisSlug; pasan: number }[] };
export async function listarResultado2(fuentes: Fuentes, alcance: Alcance, f: Fase2, filtros: FiltrosFase2): Promise<Lista<FilaResultado2> & { resumen: Confirmable2 }> {
  const todas = await conDecisiones(f, alcance), l = paginar(await filtrar(fuentes, todas, filtros), todas.length, filtros), { regla } = f.simulacion!;
  const gente = new Map((await fuentes.personas.porIds(l.filas.map((r) => r.inscripcion))).map((p) => [p.id, p]));
  const lugares = (await fuentes.inscripciones.lugares()).filter((x) => alcance.paises.includes(x.pais)), nombres = new Map(lugares.map((x) => [x.id, x.nombre]));
  return {
    ...l,
    filas: l.filas.map((r) => {
      const p = gente.get(r.inscripcion), v = valorDe(r);
      return {
        id: r.inscripcion, nombre: p ? nombreDe(p) : "Inscripción borrada", radicado: p?.radicado ?? "", pais: r.pais, ciudad: nombres.get(r.lugar) ?? "Otra ciudad", puntos: r.puntos,
        valor: regla.cumplir || v === "sin" ? v : null, pasa: r.queda, aMano: Boolean(r.mano), motivo: r.mano?.motivo ?? textoMotivos(r.motivos, minimoDe(regla, r.lugar)),
      };
    }),
    resumen: {
      total: todas.length, pasan: todas.filter((r) => r.queda).length, aMano: todas.filter((r) => r.mano).length, estimado: lugares.reduce((t, x) => t + (f.estimado[x.id] ?? 0), 0),
      paises: alcance.paises.map((pais) => ({ pais, pasan: todas.filter((r) => r.queda && r.pais === pais).length })),
    },
  };
}

/** Cambia a mano la decisión de una persona, o (`pasa: null`) vuelve a la del sistema. Queda con autor y motivo. */
export async function decidirFase2(alcance: Alcance, actor: Actor, d: { inscripcion: string; pasa: boolean | null; motivo: string }, ahora = new Date()): Promise<{ ok: true } | Fallo<"no_encontrado" | "confirmada" | "conflicto" | "datos">> {
  const motivo = d.motivo.trim();
  if (d.pasa !== null && motivo.length < MIN_MOTIVO2) return { ok: false, error: "datos", mensaje: `Escribe el motivo, con al menos ${MIN_MOTIVO2} letras.` };
  // Otra persona pudo decidir sobre alguien más al mismo tiempo: se intenta otra vez con lo último.
  for (let i = 0; i < 4; i++) {
    const f = await leerFase2();
    if (f.confirmada) return { ok: false, error: "confirmada" };
    const r = (await conDecisiones(f, alcance)).find((x) => x.inscripcion === d.inscripcion);
    if (!r) return { ok: false, error: "no_encontrado" };
    // Lo que se pide ya es así: alguien lo cambió antes. No se tapa su motivo.
    if (d.pasa === null ? !r.mano : r.queda === d.pasa) return { ok: false, error: "conflicto" };
    if (await cambiarFase2(f.revision, {}, { decisiones: decision({ inscripcion: d.inscripcion, pasa: d.pasa, motivo: d.pasa === null ? "" : motivo }, actor, ahora) })) return { ok: true };
  }
  return { ok: false, error: "conflicto" };
}

// ---------- Confirmación ----------

/**
 * Pasa a entrevista a quienes quedaron en «Pasa». Primero bloquea la fase y después registra a las personas: si se corta a la
 * mitad, repetirla termina el trabajo sin duplicar a nadie. Pide ver los cuatro países, porque decide sobre todos.
 */
export async function confirmarFase2(fuentes: Fuentes, alcance: Alcance, actor: Actor, revision: number, ahora = new Date()): Promise<{ ok: true; pasan: number; total: number; version: number } | Fallo<"alcance" | "sin_simulacion" | "vieja" | "abierta" | "sin_revisar" | "conflicto">> {
  if (!cubreTodo(alcance)) return { ok: false, error: "alcance" };
  const f = await leerFase2(), s = f.simulacion;
  if (!s) return { ok: false, error: "sin_simulacion" };
  if (f.confirmada?.lista || f.revision !== revision) return { ok: false, error: "conflicto" };
  const lista = await conDecisiones(f, { paises: PAISES });
  // Si faltan resultados, otra simulación los cambió mientras se leían.
  if (lista.length !== Object.values(s.lugares).reduce((t, l) => t + l.total, 0)) return { ok: false, error: "conflicto" };
  const pasan = lista.filter((r) => r.queda).map((r) => r.inscripcion);
  if (!f.confirmada) {
    if ((await momentoActual(ahora.getTime())).momento !== "terminada") return { ok: false, error: "abierta" };
    if (s.version !== f.version || s.huella !== (await huellaDe(f, fuentes))) return { ok: false, error: "vieja" };
    if (lista.some(sinRevisar)) return { ok: false, error: "sin_revisar" };
    const confirmada = { por: actor.nombre, usuarioId: actor.id, en: ahora, pasan: pasan.length, total: lista.length, lista: false };
    if (!(await cambiarFase2(revision, { confirmada }, { datos: f.datos }))) return { ok: false, error: "conflicto" };
  }
  await pasarAFase(3, pasan, ahora);
  await terminarConfirmacion2();
  return { ok: true, pasan: pasan.length, total: lista.length, version: s.version };
}

// ---------- Archivos para descargar ----------

export type RespuestaExportada = { persona: Persona; respuestas: { a: string; b: string }; preguntas: string[] };
export async function respuestasParaExportar({ personas }: Fuentes, alcance: Alcance, cuales: "por" | "todas"): Promise<RespuestaExportada[]> {
  const lista = (await leerAvance(personas, alcance)).filter((a) => a.respondio !== null && (cuales === "todas" || !a.valoracion));
  const r = await leerRespuestas(lista.map((a) => a.p.id));
  return lista.flatMap((a) => { const x = r.get(a.p.id); return x?.respuestas ? [{ persona: a.p, respuestas: x.respuestas, preguntas: x.preguntas ?? [] }] : []; });
}

export type ResultadoExportado = { persona: Persona; puntos: number | null; pasa: boolean; aMano: boolean; motivo: string };
export async function resultadoFase2ParaExportar(fuentes: Fuentes, alcance: Alcance, filtros: FiltrosFase2): Promise<ResultadoExportado[]> {
  const f = await leerFase2();
  if (!f.simulacion) return [];
  const { regla } = f.simulacion, lista = await filtrar(fuentes, await conDecisiones(f, alcance), filtros);
  const gente = new Map((await fuentes.personas.porIds(lista.map((r) => r.inscripcion))).map((p) => [p.id, p]));
  return lista.flatMap((r) => { const persona = gente.get(r.inscripcion); return persona ? [{ persona, puntos: r.puntos, pasa: r.queda, aMano: Boolean(r.mano), motivo: r.mano?.motivo ?? textoMotivos(r.motivos, minimoDe(regla, r.lugar)) }] : []; });
}
