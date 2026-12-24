// Fase 1: criterios, simulación, decisiones a mano y confirmación. Simular no cambia a nadie de fase: eso solo lo hace
// confirmar. Los criterios valen para los cuatro países; las cifras y las personas se muestran según los países de cada quien.
import "server-only";
import { ObjectId } from "mongodb";
import { plazoConvocatoria } from "@/shared/config/convocatoria";
import { esPais, PAISES, type PaisSlug } from "@/shared/config/paises";
import { configVigente } from "@/shared/convocatoria/almacen";
import { fechasDe } from "@/shared/convocatoria/fases";
import { FASE_1 } from "@/shared/config/fases";
import { pasarAFase } from "../participantes";
import type { Actor, Alcance, Inscripciones, Lugar, Persona, Personas } from "../tipos";
import { MIN_MOTIVO, TAM_PAGINA_FASE1 } from "./config";
import { AJUSTES_VACIOS, errorAjustes, evaluarPersona, maximoPosible, minimoInalcanzable, minimoVigente, textoCondicion, textoMotivo, type Ajustes, type Criterio, type Evaluado, type Pregunta } from "./criterios";
import type { FiltrosFase1 } from "./filtros";
import {
  borrarResultados, cambiarFase1, crearFase1, decisionesVigentes, guardarDecision, guardarResultados, leerFase1, leerResultado, leerResultados, terminarConfirmacion,
  type Conteo, type Decision, type Fase1, type ResultadoCorto, type ResultadoGuardado, type Simulacion,
} from "./repository";

export type Fuentes = { inscripciones: Inscripciones; personas: Personas };
type Fallo<E extends string> = { ok: false; error: E; mensaje?: string };

// ---------- Estado de la fase ----------

export type PaisAbierto = { pais: PaisSlug; prorrogaHasta: number | null };
/** Países donde todavía puede entrar una inscripción. Uno en «Muy pronto», sin fecha ni inscritos, no participa. */
async function paisesAbiertos(porPais: Partial<Record<PaisSlug, number>>, ahora: number): Promise<PaisAbierto[]> {
  const config = await configVigente();
  return PAISES.flatMap((pais) => {
    const p = plazoConvocatoria(pais, { entorno: config, ahora });
    if (p.fase === "cerrada" || (p.fase === "proxima" && !p.abreEn && !porPais[pais])) return [];
    return [{ pais, prorrogaHasta: p.fase === "prorroga" ? (p.prorrogaHasta ?? null) : null }];
  });
}
type Viejo = "criterios" | "fecha" | "inscritos" | null;
const INICIO_ORIGINAL = "2027-02-16";
/** Por qué la simulación ya no sirve. Con la fase confirmada queda como estaba ese día. */
const vejez = (f: Fase1, huella: string, inicio: string): Viejo =>
  (!f.simulacion || f.confirmada ? null : f.simulacion.version !== f.version ? "criterios" : (f.simulacion.inicio ?? INICIO_ORIGINAL) !== inicio ? "fecha" : f.simulacion.huella !== huella ? "inscritos" : null);
const cubreTodo = (a: Alcance): boolean => PAISES.every((p) => a.paises.includes(p));

export type Confirmada = { por: string; en: number; lista: boolean };
export type VistaFase1 = {
  revision: number; version: number; /** Primer día de la fase. */ inicio: string; ajustes: Ajustes; preguntas: Pregunta[]; lugares: Lugar[];
  confirmada: Confirmada | null; viejo: Viejo; versionSimulada: number | null; abiertos: PaisAbierto[]; inscritos: number; todosLosPaises: boolean;
};
export async function verFase1({ inscripciones }: Fuentes, alcance: Alcance, ahora = Date.now()): Promise<{ vista: VistaFase1; fase: Fase1 }> {
  const [fase, estado, { inicio }] = await Promise.all([leerFase1(), inscripciones.estado(), fechasDe(FASE_1)]);
  const c = fase.confirmada;
  return {
    fase,
    vista: {
      revision: fase.revision, version: fase.version, inicio, preguntas: await inscripciones.preguntas(), lugares: (await inscripciones.lugares()).filter((l) => alcance.paises.includes(l.pais)),
      ajustes: { criterios: fase.criterios, minimo: fase.minimo, estimado: fase.estimado },
      confirmada: c ? { por: c.por, en: c.en.getTime(), lista: c.lista } : null,
      viejo: vejez(fase, estado.huella, inicio), versionSimulada: fase.simulacion?.version ?? null,
      abiertos: c ? [] : await paisesAbiertos(estado.porPais, ahora),
      inscritos: alcance.paises.reduce((a, p) => a + (estado.porPais[p] ?? 0), 0), todosLosPaises: cubreTodo(alcance),
    },
  };
}

// ---------- Criterios ----------

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Guarda criterios, mínimo y estimado. Cambiar quién pasa crea una versión; cambiar solo el estimado, no. */
export async function guardarAjustes({ inscripciones }: Fuentes, alcance: Alcance, actor: Actor, revision: number, nuevos: Ajustes, ahora = new Date()): Promise<{ ok: true; version: number } | Fallo<"conflicto" | "confirmada" | "datos">> {
  const f = await leerFase1();
  if (f.confirmada) return { ok: false, error: "confirmada" };
  if (f.revision !== revision) return { ok: false, error: "conflicto" };
  const reglas = { criterios: nuevos.criterios, minimo: nuevos.minimo };
  const mensaje = errorAjustes(nuevos, await inscripciones.preguntas());
  if (mensaje) return { ok: false, error: "datos", mensaje };
  if (reglas.minimo !== f.minimo && minimoInalcanzable(reglas)) return { ok: false, error: "datos", mensaje: `El máximo posible es ${maximoPosible(reglas.criterios)} puntos.` };
  // El estimado de un país que la persona no ve se conserva: su pantalla no lo recibió.
  const conocidos = new Set((await inscripciones.lugares()).map((l) => l.id));
  const visible = (lugar: string) => { const p = lugar.split("|")[0]!; return esPais(p) && alcance.paises.includes(p); };
  const estimado = Object.fromEntries([...Object.entries(f.estimado).filter(([l]) => !visible(l)), ...Object.entries(nuevos.estimado).filter(([l]) => conocidos.has(l) && visible(l))]);
  const cambia = !igual(reglas, { criterios: f.criterios, minimo: f.minimo });
  const version = cambia ? f.version + 1 : f.version;
  const historial = { version, por: actor.nombre, usuarioId: actor.id, en: ahora, ...reglas };
  const guardo = f.revision === 0 ? await crearFase1({ ...AJUSTES_VACIOS, ...reglas, estimado }, { ...historial, version: 1 }) : await cambiarFase1(revision, { ...reglas, estimado, version }, cambia ? { historial } : {});
  return guardo ? { ok: true, version: f.revision === 0 ? 1 : version } : { ok: false, error: "conflicto" };
}

// ---------- Simulación ----------

export async function simular({ inscripciones, personas }: Fuentes, actor: Actor, revision: number, ahora = new Date()): Promise<{ ok: true; total: number; pasan: number; version: number } | Fallo<"conflicto" | "confirmada" | "datos">> {
  const f = await leerFase1();
  if (f.confirmada) return { ok: false, error: "confirmada" };
  if (f.revision !== revision) return { ok: false, error: "conflicto" };
  if (!f.criterios.some((k) => k.activo)) return { ok: false, error: "datos", mensaje: "Agrega al menos un criterio activo para simular." };
  const catalogo = await inscripciones.preguntas();
  const mensaje = errorAjustes(f, catalogo) ?? (minimoInalcanzable(f) ? `El puntaje mínimo es ${minimoVigente(f)} y solo se pueden sumar ${maximoPosible(f.criterios)}. Cámbialo en «Quiénes pasan».` : null);
  if (mensaje) return { ok: false, error: "datos", mensaje };

  // La huella va primero: si entra una inscripción mientras se calcula, la simulación queda marcada como vieja.
  const [{ huella }, { inicio }] = await Promise.all([inscripciones.estado(), fechasDe(FASE_1)]);
  const usadas = new Set(f.criterios.map((k) => k.pregunta));
  const preguntas = catalogo.filter((q) => usadas.has(q.id)), porId = new Map(preguntas.map((q) => [q.id, q]));
  const todas = await inscripciones.respuestas([...usadas]);
  const repetidas = await personas.repetidas(todas.map((r) => r.id));
  const id = new ObjectId();
  const lugares: Record<string, Conteo> = {}, motivos: Simulacion["motivos"] = {};
  let total = 0, pasan = 0;
  const lista: ResultadoGuardado[] = [];
  for (const r of todas) {
    if (repetidas.has(r.id)) continue;
    const e = evaluarPersona(f, porId, r, inicio);
    const c = (lugares[r.lugar] ??= { total: 0, pasan: 0 });
    c.total++; total++;
    if (e.pasa) { c.pasan++; pasan++; }
    for (const m of e.corte ? ["corte"] : e.fallos) { const x = (motivos[r.lugar] ??= {}); x[m] = (x[m] ?? 0) + 1; }
    lista.push({ simulacion: id, inscripcion: r.id, pais: r.pais, lugar: r.lugar, ...e });
  }
  const simulacion: Simulacion = { id, version: f.version, ajustes: { criterios: f.criterios, minimo: f.minimo }, preguntas, huella, inicio, por: actor.nombre, en: ahora, lugares, motivos, repetidas: repetidas.size };
  let guardo = false;
  try {
    await guardarResultados(lista);
    guardo = await cambiarFase1(revision, { simulacion, ...(f.simulacion ? { anterior: f.simulacion } : {}) });
  } finally {
    if (!guardo) await borrarResultados(id);
  }
  if (!guardo) return { ok: false, error: "conflicto" };
  if (f.simulacion) await borrarResultados(f.simulacion.id);
  return { ok: true, total, pasan, version: f.version };
}

export type Cambio = { total: number; pasan: number } | null;
export type LineaLugar = { id: string; nombre: string; total: number; pasan: number; estimado: number; antes: Cambio };
export type ResumenSimulacion = {
  en: number; por: string; version: number; anterior: { en: number; version: number } | null;
  todo: LineaLugar; paises: (LineaLugar & { pais: PaisSlug; ciudades: LineaLugar[] })[];
  motivos: { id: string; nombre: string; condicion: string; cuantos: number; antes: number | null }[];
  repetidas: number; aMano: number;
};

export function resumir(f: Fase1, lugares: Lugar[], aMano: number): ResumenSimulacion | null {
  const s = f.simulacion, a = f.anterior;
  if (!s) return null;
  const linea = (id: string, nombre: string, L: Lugar[]): LineaLugar => {
    const sumar = (x: Simulacion) => L.reduce((t, l) => ({ total: t.total + (x.lugares[l.id]?.total ?? 0), pasan: t.pasan + (x.lugares[l.id]?.pasan ?? 0) }), { total: 0, pasan: 0 });
    return { id, nombre, ...sumar(s), estimado: L.reduce((t, l) => t + (f.estimado[l.id] ?? 0), 0), antes: a ? sumar(a) : null };
  };
  const porMotivo = (x: Simulacion, m: string) => lugares.reduce((t, l) => t + (x.motivos[l.id]?.[m] ?? 0), 0);
  const preguntas = new Map(s.preguntas.map((q) => [q.id, q]));
  const motivo = (id: string, nombre: string, condicion: string) => ({ id, nombre, condicion, cuantos: porMotivo(s, id), antes: a ? porMotivo(a, id) : null });
  return {
    en: s.en.getTime(), por: s.por, version: s.version, anterior: a ? { en: a.en.getTime(), version: a.version } : null,
    todo: linea("", "Todos", lugares),
    paises: PAISES.flatMap((pais) => {
      const L = lugares.filter((l) => l.pais === pais), p = linea(pais, "", L);
      return p.total ? [{ ...p, pais, ciudades: L.map((l) => linea(l.id, l.nombre, [l])).filter((c) => c.total || c.estimado) }] : [];
    }),
    motivos: [
      ...s.ajustes.criterios.filter((k) => k.activo && k.grupo === "debe").map((k) => motivo(k.id, `No cumple: ${k.nombre}`, textoCondicion(k, preguntas.get(k.pregunta)))),
      ...(minimoVigente(s.ajustes) ? [motivo("corte", "No llega al puntaje mínimo", `${s.ajustes.minimo} puntos o más`)] : []),
    ],
    repetidas: s.repetidas, aMano,
  };
}
export const contarDecisiones = async (f: Fase1, alcance: Alcance): Promise<number> => (await conDecisiones(f, alcance)).filter((r) => r.mano).length;

// ---------- Resultado ----------

export type AlcanceSensible = Alcance & { verSensibles: boolean };
/** Criterios sobre un dato sensible, si quien mira no puede verlo: no se le dice quién lo cumple y quién no. */
export const reservados = (s: Simulacion | undefined, a: AlcanceSensible): ReadonlySet<string> => {
  const q = new Set(a.verSensibles ? [] : s?.preguntas.filter((x) => x.sensible).map((x) => x.id));
  return new Set(s?.ajustes.criterios.filter((k) => q.has(k.pregunta)).map((k) => k.id));
};

type ConDecision = ResultadoCorto & { mano: Decision | undefined; queda: boolean };
/** Resultado de cada persona con la decisión que vale: la del sistema, o la cambiada a mano. */
export async function conDecisiones(f: Fase1, alcance: Alcance): Promise<ConDecision[]> {
  if (!f.simulacion) return [];
  const [lista, manos] = await Promise.all([leerResultados(f.simulacion.id, alcance.paises), decisionesVigentes(f)]);
  return lista.map((r) => { const mano = manos.get(r.inscripcion); return { ...r, mano, queda: mano ? Boolean(mano.pasa) : r.pasa }; });
}
const ordenar = (a: ConDecision, b: ConDecision) => Number(b.queda) - Number(a.queda) || b.puntos - a.puntos || (a.inscripcion < b.inscripcion ? -1 : 1);

async function filtrar({ inscripciones }: Fuentes, lista: ConDecision[], f: FiltrosFase1, ocultos: ReadonlySet<string>): Promise<ConDecision[]> {
  const halladas = f.q ? await inscripciones.buscar(f.q) : null;
  return lista.filter((r) =>
    (!f.pais || r.pais === f.pais) && (!f.ciudad || r.lugar === f.ciudad) && (!f.decision || (f.decision === "si") === r.queda) &&
    (!f.motivo || (f.motivo === "corte" ? r.corte : !ocultos.has(f.motivo) && r.fallos.includes(f.motivo))) && (!f.mano || r.mano) && (!halladas || halladas.has(r.inscripcion))).sort(ordenar);
}

export type FilaResultado = { id: string; nombre: string; radicado: string; pais: PaisSlug; ciudad: string; puntos: number; pasa: boolean; aMano: boolean; motivo: string };
export type Confirmable = { total: number; pasan: number; aMano: number; estimado: number; paises: { pais: PaisSlug; pasan: number }[] };
export type ListaResultado = { filas: FilaResultado[]; cuenta: number; pagina: number; paginas: number; resumen: Confirmable };

export async function listarResultado(fuentes: Fuentes, alcance: AlcanceSensible, f: Fase1, filtros: FiltrosFase1): Promise<ListaResultado> {
  const ocultos = reservados(f.simulacion, alcance), todas = await conDecisiones(f, alcance), lista = await filtrar(fuentes, todas, filtros, ocultos);
  const paginas = Math.max(1, Math.ceil(lista.length / TAM_PAGINA_FASE1)), pagina = Math.min(filtros.pagina, paginas);
  const visibles = lista.slice((pagina - 1) * TAM_PAGINA_FASE1, pagina * TAM_PAGINA_FASE1);
  const gente = new Map((await fuentes.personas.porIds(visibles.map((r) => r.inscripcion))).map((p) => [p.id, p]));
  const lugares = (await fuentes.inscripciones.lugares()).filter((l) => alcance.paises.includes(l.pais)), nombres = new Map(lugares.map((l) => [l.id, l.nombre]));
  return {
    cuenta: lista.length, pagina, paginas,
    filas: visibles.map((r) => {
      const p = gente.get(r.inscripcion);
      return { id: r.inscripcion, nombre: p ? `${p.nombres} ${p.apellidos}`.trim() : "Inscripción borrada", radicado: p?.radicado ?? "", pais: r.pais, ciudad: nombres.get(r.lugar) ?? "Otra ciudad", puntos: r.puntos, pasa: r.queda, aMano: Boolean(r.mano), motivo: r.mano?.motivo ?? textoMotivo(r, f.simulacion!.ajustes, ocultos) };
    }),
    resumen: {
      total: todas.length, pasan: todas.filter((r) => r.queda).length, aMano: todas.filter((r) => r.mano).length,
      estimado: lugares.reduce((t, l) => t + (f.estimado[l.id] ?? 0), 0),
      paises: alcance.paises.map((pais) => ({ pais, pasan: todas.filter((r) => r.queda && r.pais === pais).length })),
    },
  };
}

export type LineaDetalle = { nombre: string; condicion: string; valor: string; cumple: boolean; puntos: number; de: number };
export type DetallePersona = {
  id: string; nombre: string; radicado: string; pais: PaisSlug; ciudad: string; menor: boolean; pasa: boolean; sistema: boolean; motivo: string;
  debe: LineaDetalle[]; suma: LineaDetalle[]; puntos: number; maximo: number; minimo: number; en: number; version: number;
  /** null: quien consulta no puede ver datos sensibles, y el servidor no los envía. */
  sensibles: { nombre: string; valor: string }[] | null;
  mano: { motivo: string; por: string; en: number } | null;
};
export async function verPersona({ inscripciones, personas }: Fuentes, alcance: AlcanceSensible, id: string, hoy = new Date()): Promise<DetallePersona | null> {
  const f = await leerFase1(), s = f.simulacion;
  const r = s && (await leerResultado(s.id, id));
  if (!s || !r || !alcance.paises.includes(r.pais)) return null;
  const [[p], manos, sensibles] = await Promise.all([personas.porIds([id]), decisionesVigentes(f), alcance.verSensibles ? inscripciones.reservados(id) : null]);
  if (!p) return null;
  const preguntas = new Map(s.preguntas.map((q) => [q.id, q])), mano = manos.get(id), ocultos = reservados(s, alcance);
  const linea = (k: Criterio): LineaDetalle => {
    const e: Evaluado | undefined = r.detalle[k.id];
    return { nombre: k.nombre, condicion: textoCondicion(k, preguntas.get(k.pregunta)), valor: e?.texto ?? "No respondió", cumple: e?.cumple ?? false, puntos: e?.puntos ?? 0, de: k.puntos };
  };
  const activos = s.ajustes.criterios.filter((k) => k.activo);
  const adulto = new Date(hoy); adulto.setFullYear(adulto.getFullYear() - 18);
  return {
    id, nombre: `${p.nombres} ${p.apellidos}`.trim(), radicado: p.radicado, pais: p.pais, ciudad: p.ciudad, menor: p.fechaNacimiento > adulto.toISOString().slice(0, 10),
    pasa: mano ? Boolean(mano.pasa) : r.pasa, sistema: r.pasa, motivo: textoMotivo(r, s.ajustes, ocultos),
    debe: activos.filter((k) => k.grupo === "debe" && !ocultos.has(k.id)).map(linea), suma: activos.filter((k) => k.grupo === "suma").map(linea),
    puntos: r.puntos, maximo: maximoPosible(s.ajustes.criterios), minimo: minimoVigente(s.ajustes), en: s.en.getTime(), version: s.version, sensibles,
    mano: mano ? { motivo: mano.motivo, por: mano.por, en: mano.en.getTime() } : null,
  };
}

/** Cambia a mano la decisión de una persona, o (`pasa: null`) vuelve a la del sistema. Queda en el historial con autor y motivo. */
export async function decidir(alcance: Alcance, actor: Actor, d: { inscripcion: string; pasa: boolean | null; motivo: string }, ahora = new Date()): Promise<{ ok: true } | Fallo<"no_encontrado" | "confirmada" | "conflicto" | "datos">> {
  const motivo = d.motivo.trim();
  if (d.pasa !== null && motivo.length < MIN_MOTIVO) return { ok: false, error: "datos", mensaje: `Escribe el motivo, con al menos ${MIN_MOTIVO} letras.` };
  // Otra persona pudo decidir sobre alguien más al mismo tiempo: se intenta otra vez con lo último.
  for (let i = 0; i < 4; i++) {
    const f = await leerFase1();
    if (f.confirmada) return { ok: false, error: "confirmada" };
    const r = f.simulacion && (await leerResultado(f.simulacion.id, d.inscripcion));
    if (!r || !alcance.paises.includes(r.pais)) return { ok: false, error: "no_encontrado" };
    const actual = (await decisionesVigentes(f)).get(d.inscripcion);
    // Lo que se pide ya es así: alguien lo cambió antes. No se tapa su motivo.
    if (d.pasa === null ? !actual : (actual ? actual.pasa : r.pasa) === d.pasa) return { ok: false, error: "conflicto" };
    if (await guardarDecision(f.revision, { inscripcion: d.inscripcion, pasa: d.pasa, motivo }, actor, ahora)) return { ok: true };
  }
  return { ok: false, error: "conflicto" };
}

// ---------- Confirmación ----------

/**
 * Pasa a la fase 2 a quienes quedaron en «Pasa». Primero bloquea la fase y después registra a las personas: si se corta a la
 * mitad, repetirla termina el trabajo sin duplicar a nadie. Pide ver los cuatro países, porque decide sobre todos.
 */
export async function confirmar({ inscripciones }: Fuentes, alcance: Alcance, actor: Actor, revision: number, ahora = new Date()): Promise<{ ok: true; pasan: number; total: number; version: number } | Fallo<"alcance" | "sin_simulacion" | "vieja" | "abiertos" | "conflicto">> {
  if (!cubreTodo(alcance)) return { ok: false, error: "alcance" };
  const f = await leerFase1(), s = f.simulacion;
  if (!s) return { ok: false, error: "sin_simulacion" };
  if (f.confirmada?.lista || f.revision !== revision) return { ok: false, error: "conflicto" };
  const todos = { paises: PAISES };
  const lista = await conDecisiones(f, todos);
  // Si faltan resultados, otra simulación los cambió mientras se leían.
  if (lista.length !== Object.values(s.lugares).reduce((t, l) => t + l.total, 0)) return { ok: false, error: "conflicto" };
  const pasan = lista.filter((r) => r.queda).map((r) => r.inscripcion);
  if (!f.confirmada) {
    const [estado, { inicio }] = await Promise.all([inscripciones.estado(), fechasDe(FASE_1)]);
    if (vejez(f, estado.huella, inicio)) return { ok: false, error: "vieja" };
    if ((await paisesAbiertos(estado.porPais, ahora.getTime())).length) return { ok: false, error: "abiertos" };
    if (!(await cambiarFase1(revision, { confirmada: { por: actor.nombre, usuarioId: actor.id, en: ahora, pasan: pasan.length, total: lista.length, lista: false } }))) return { ok: false, error: "conflicto" };
  }
  await pasarAFase(2, pasan, ahora);
  await terminarConfirmacion();
  return { ok: true, pasan: pasan.length, total: lista.length, version: s.version };
}

// ---------- Exportación ----------

export type FilaExportada = { persona: Persona; ciudad: string; puntos: number; pasa: boolean; aMano: boolean; motivo: string };
export async function resultadoParaExportar(fuentes: Fuentes, alcance: AlcanceSensible, filtros: FiltrosFase1): Promise<FilaExportada[]> {
  const f = await leerFase1();
  if (!f.simulacion) return [];
  const ocultos = reservados(f.simulacion, alcance), lista = await filtrar(fuentes, await conDecisiones(f, alcance), filtros, ocultos);
  const gente = new Map((await fuentes.personas.porIds(lista.map((r) => r.inscripcion))).map((p) => [p.id, p]));
  return lista.flatMap((r) => { const persona = gente.get(r.inscripcion); return persona ? [{ persona, ciudad: persona.ciudad, puntos: r.puntos, pasa: r.queda, aMano: Boolean(r.mano), motivo: r.mano?.motivo ?? textoMotivo(r, f.simulacion!.ajustes, ocultos) }] : []; });
}
