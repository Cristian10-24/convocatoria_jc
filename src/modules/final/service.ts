// Selección final en el panel: leer, cambiar y confirmar. El servidor calcula otra vez cada resultado; nadie envía cuentas desde la
// pantalla. Cada quien ve y cambia las ciudades de sus países; la fórmula general pide los cuatro.
import "server-only";
import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { hoyBogota, type Fase } from "@/shared/config/fases";
import { esPais, PAISES, type PaisSlug } from "@/shared/config/paises";
import type { AccionFinal } from "./acciones";
import { avisosDe, calcular, firmaMetas, type Aviso, type Calculo, type Candidato, type Fila, type Mano } from "./calculo";
import { cifra, criteriosDe, cuantas, errorCupos, errorFormula, FORMULA_INICIAL, NOMBRE_META, textoCriterios, totalReservado, type Cupos, type Formula, type Lugar, type Pregunta } from "./config";
import { borrarResultado, gruposDe, guardarFinal, guardarResultado, leerFinal, leerResultados, type Confirmada, type Final, type FilaGuardada, type Grupo } from "./repository";

/** Lo que la selección final necesita de otros módulos (`src/app/_datos/final.ts`). */
export type Fuente = {
  fases(): Promise<{ entrevistas?: Fase; final?: Fase }>;
  /** Quienes tuvieron entrevista, y cuántas personas por ciudad quedaron sin ella. null: la fase 2 no está confirmada. */
  gente(): Promise<{ candidatos: Candidato[]; sinEntrevista: Record<string, number> } | null>;
  preguntas(): Promise<Pregunta[]>;
  lugares(): Promise<Lugar[]>;
  /** Ya salió un correo con el resultado a alguna de estas personas, o ya tiene contrato. */
  avisadas(ids: string[]): Promise<boolean>;
};
export type Actor = { id: string; nombre: string };
export type Alcance = { paises: readonly PaisSlug[]; verSensibles: boolean };
/** `gestiona`: fórmula, cupos, decisiones y confirmar. `reabre`: abrir una ciudad confirmada. */
export type Permisos = { gestiona: boolean; reabre: boolean };

export type Ciudad = Omit<Calculo, "bajo" | "falta"> & {
  lugar: Lugar; formula: Formula; origen: "general" | "propia" | "bloqueada"; /** La bloqueada era propia. */ propia: boolean; cupos: Cupos | null;
  bajo: number; falta: string[]; sinEntrevista: number; avisos: Aviso[]; confirmada: Confirmada | null;
};
export type Espera = "fase2" | "entrevistas" | null;
export type Contexto = {
  estado: Final; fases: Awaited<ReturnType<Fuente["fases"]>>; preguntas: Pregunta[]; gente: Map<string, Candidato>; ciudades: Ciudad[];
  /** Lo que falta para ver un resultado. La fórmula y los cupos se pueden preparar antes. */
  espera: Espera;
  /** Hoy en Bogotá. */
  hoy: string;
};
export const cubreTodo = (a: Pick<Alcance, "paises">): boolean => PAISES.every((p) => a.paises.includes(p));
export const generalDe = (e: Final): Formula => e.general ?? FORMULA_INICIAL;
const paisDe = (lugar: string): PaisSlug | null => { const p = lugar.split("|")[0]!; return esPais(p) ? p : null; };
const visible = (a: Pick<Alcance, "paises">, lugar: string): boolean => { const p = paisDe(lugar); return Boolean(p && a.paises.includes(p)); };
const manosDe = (e: Final): Map<string, Mano> => new Map(Object.entries(e.manos));

export async function contexto(fuente: Fuente, ahora = Date.now()): Promise<Contexto> {
  const [estado, fases, preguntas, lugares, todos] = await Promise.all([leerFinal(), fuente.fases(), fuente.preguntas(), fuente.lugares(), fuente.gente()]);
  const guardados = await leerResultados(Object.values(estado.confirmadas).map((c) => c.resultado));
  const espera: Espera = !todos ? "fase2" : fases.entrevistas?.fin && hoyBogota(ahora) <= fases.entrevistas.fin ? "entrevistas" : null;
  // Si después de confirmar alguien cambia de ciudad, sigue donde quedó.
  const fijos = new Set([...guardados.values()].flatMap((l) => l.map((f) => f.id)));
  const de = new Map<string, Candidato[]>();
  if (!espera) for (const c of todos!.candidatos) if (!fijos.has(c.id)) { if (!de.has(c.lugar)) de.set(c.lugar, []); de.get(c.lugar)!.push(c); }
  const manos = manosDe(estado);
  const ciudades = lugares.filter((l) => de.has(l.id) || estado.cupos[l.id] || estado.propias[l.id] || estado.confirmadas[l.id] || !l.id.endsWith("|otra")).map((lugar): Ciudad => {
    const conf = estado.confirmadas[lugar.id], sinEntrevista = espera ? 0 : (todos!.sinEntrevista[lugar.id] ?? 0);
    if (conf) {
      const filas = guardados.get(conf.resultado.toHexString()) ?? [], de = (g: FilaGuardada["grupo"]) => filas.filter((f) => f.grupo === g), sel = de("sel");
      return {
        lugar, formula: conf.formula, origen: "bloqueada", propia: conf.propia, cupos: conf.cupos, sel, esp: de("esp"), bajo: de("bajo").length, falta: [], sinEntrevista, empate: null, libres: conf.libres, decidida: Boolean(estado.metas[lugar.id]), avisos: [], confirmada: conf,
        metas: (Object.keys(NOMBRE_META) as (keyof typeof NOMBRE_META)[]).filter((m) => conf.cupos[m]).map((meta) => { const van = sel.filter((f) => f[meta]).length; return { meta, van, minimo: conf.cupos[meta], faltan: Math.max(0, conf.cupos[meta] - van), hay: false }; }),
      };
    }
    const propia = estado.propias[lugar.id], formula = propia ?? generalDe(estado), cupos = estado.cupos[lugar.id] ?? null;
    const c = calcular(formula, cupos, { manos, empates: estado.empates[lugar.id] ?? [], meta: estado.metas[lugar.id] }, de.get(lugar.id) ?? []);
    return { ...c, lugar, formula, origen: propia ? "propia" : "general", propia: Boolean(propia), cupos, bajo: c.bajo.length, sinEntrevista, avisos: avisosDe(c, cupos), confirmada: null };
  });
  return { estado, fases, preguntas, gente: new Map((todos?.candidatos ?? []).map((c) => [c.id, c])), ciudades, espera, hoy: hoyBogota(ahora) };
}
/** Las ciudades de quien mira. Las que no tienen personas ni cupos solo cuentan en la fórmula y al agregar cupos. */
export const misCiudades = (c: Contexto, a: Pick<Alcance, "paises">): Ciudad[] => c.ciudades.filter((x) => a.paises.includes(x.lugar.pais));
export const conMovimiento = (x: Ciudad): boolean => Boolean(x.cupos || x.sel.length || x.esp.length || x.bajo || x.falta.length || x.confirmada);

export const huellaDe = (l: readonly Ciudad[]): string => createHash("sha256").update(JSON.stringify(l.map((x) => [x.lugar.id, x.formula, x.cupos, x.sel.map((f) => [f.id, f.total, f.por]), x.esp.map((f) => [f.id, f.total]), x.bajo, x.libres]))).digest("base64url").slice(0, 22);
/** Se pueden confirmar ya: nada las detiene y alguien queda con cupo. */
export const lista = (x: Ciudad): boolean => !x.confirmada && !x.avisos.length && x.sel.length > 0;

// ---------- Textos ----------

export const textoMeta = (m: { meta: keyof typeof NOMBRE_META; faltan: number }): string => (m.faltan === 1 ? `Falta 1 ${NOMBRE_META[m.meta].uno}` : `Faltan ${cifra(m.faltan)} ${NOMBRE_META[m.meta].varios}`);
export function textoAvisos(x: Ciudad): string[] {
  return [
    ...(x.avisos.includes("cupos") ? ["Faltan sus cupos"] : []), ...(x.falta.length ? [cuantas(x.falta.length, "persona sin nota", "personas sin nota")] : []), ...(x.empate ? ["Empate en los últimos cupos"] : []),
    ...(x.avisos.includes("meta") ? x.metas.filter((m) => m.faltan).map(textoMeta) : []),
  ];
}
/** Por qué está donde está. `ver`: puede saber de qué grupo es el mínimo y cuánto le faltó. */
export function razonDe(x: Ciudad, f: Fila, mano: Mano | undefined, ver: boolean, reservado: boolean): string {
  if (mano) return mano.da === "si" ? "Cambio a mano" : "Salió con un cambio a mano";
  if (f.por === "pun") return "Por puntaje";
  if (f.por === "min") return ver || f.meta === "col" || f.meta === "bac" ? `Para cumplir el mínimo de ${NOMBRE_META[f.meta!].varios}` : "Para cumplir un mínimo";
  const ultimo = x.sel.findLast((s) => s.por === "pun");
  if (!ultimo || (reservado && !ver)) return "Sigue en la lista";
  const d = Math.round((ultimo.total - f.total) * 10) / 10;
  return d > 0 ? `A ${cifra(d)} ${d === 1 ? "punto" : "puntos"} del último cupo` : x.empate?.entre.includes(f.id) ? "Empate en el último cupo" : d < 0 || x.libres ? "Su lugar pasó a cumplir un mínimo" : `Mismo puntaje, menor nota de ${x.formula.reglas.empate === "ent" ? "entrevista" : "prueba"}`;
}

// ---------- Una persona ----------

export type ParteVista = { nombre: string; detalle: string; peso: number; resultado: number };
export type PersonaVista = {
  id: string; revision: number; nombre: string; radicado: string; ciudad: string; edad: number; conCupo: boolean; total: number | null; puesto: number; de: number; razon: string;
  /** null: su rol no ve el detalle. */
  partes: ParteVista[] | null; puntos: { nombre: string; puntos: number }[]; tope: boolean; formula: string;
  mano: { motivo: string; por: string; en: number; da: "si" | "no" } | null; bloqueada: boolean;
  /** Qué pasa si se cambia a mano. */
  efecto: string;
};
export const anios = (nacimiento: string, hoy: string): number => Number(hoy.slice(0, 4)) - Number(nacimiento.slice(0, 4)) - Number(hoy.slice(5) < nacimiento.slice(5));
export async function verPersona(fuente: Fuente, alcance: Alcance, id: string, ahora = Date.now()): Promise<PersonaVista | null> {
  const c = await contexto(fuente, ahora), x = misCiudades(c, alcance).find((y) => [...y.sel, ...y.esp].some((f) => f.id === id));
  if (!x) return null;
  const conCupo = x.sel.some((f) => f.id === id), grupo = conCupo ? x.sel : x.esp, puesto = grupo.findIndex((f) => f.id === id), f = grupo[puesto]!, p = c.gente.get(id), mano = c.estado.manos[id], reservado = totalReservado(x.formula, c.preguntas);
  const etiqueta = (pregunta: string, r: string[]) => r.map((o) => c.preguntas.find((q) => q.id === pregunta)?.opciones.find((y) => y.id === o)?.etiqueta ?? o).join(", ");
  return {
    id, revision: c.estado.revision, nombre: p?.nombre ?? "Inscripción borrada", radicado: p?.radicado ?? "", ciudad: x.lugar.nombre, edad: p ? anios(p.fechaNacimiento, hoyBogota(ahora)) : 0, conCupo, total: reservado && !alcance.verSensibles ? null : f.total, puesto: puesto + 1, de: grupo.length,
    razon: razonDe(x, f, mano, alcance.verSensibles, reservado),
    partes: alcance.verSensibles ? criteriosDe(x.formula).map((k): ParteVista => {
      const parte = f.partes[k.id] ?? { valor: 0 }, extra = x.formula.extras.find((e) => e.id === k.id);
      const sin = k.id === "nota" ? p?.nota === null : k.id === "pru" && p?.prueba === null;
      return { nombre: k.nombre, detalle: extra ? `${parte.respuesta?.length ? etiqueta(extra.pregunta, parte.respuesta) : "No respondió"}. Vale ${cifra(parte.valor)} de 100` : k.id === "ent" ? `${cifra(f.entrevista)} de 5` : sin ? "Sin puntaje" : `${cifra(parte.valor)} de 100`, peso: k.peso, resultado: Math.round(parte.valor * k.peso) / 100 };
    }) : null,
    puntos: alcance.verSensibles ? f.puntos.map((y) => ({ nombre: y.nombre, puntos: y.puntos })) : [], tope: alcance.verSensibles && f.puntos.reduce((t, y) => t + y.puntos, 0) > f.extra, formula: x.propia ? `Con la fórmula propia de ${x.lugar.nombre}.` : "Con la fórmula general.",
    mano: mano ? { motivo: mano.motivo, por: mano.por, en: new Date(mano.en).getTime(), da: mano.da } : null, bloqueada: Boolean(x.confirmada), efecto: x.confirmada || mano ? "" : efectoDe(c, x, id, conCupo),
  };
}
/** Quién entra o sale si a esta persona se le cambia el resultado. */
function efectoDe(c: Contexto, x: Ciudad, id: string, conCupo: boolean): string {
  const manos = manosDe(c.estado).set(id, { da: conCupo ? "no" : "si", motivo: "", por: "", usuarioId: "", en: new Date(0) });
  const gente = [...x.sel, ...x.esp].flatMap((f) => c.gente.get(f.id) ?? []), n = calcular(x.formula, x.cupos, { manos, empates: c.estado.empates[x.lugar.id] ?? [], meta: c.estado.metas[x.lugar.id] }, gente);
  const antes = new Set(x.sel.map((f) => f.id)), luego = new Set(n.sel.map((f) => f.id)), otra = conCupo ? n.sel.find((f) => !antes.has(f.id)) : x.sel.find((f) => !luego.has(f.id)), nombre = otra && (c.gente.get(otra.id)?.nombre ?? "Otra persona");
  const base = nombre ? (conCupo ? `Su cupo pasa a ${nombre}, que sigue en la lista.` : `Para darle el cupo, ${nombre} vuelve a la lista de espera.`) : conCupo ? "Su cupo queda libre." : "Ocupa un cupo libre.";
  return n.metas.filter((m) => m.faltan).length > x.metas.filter((m) => m.faltan).length ? `${base} Una meta del grupo deja de cumplirse.` : base;
}

// ---------- Cambios ----------

export type Resultado = { ok: true; aviso: string; cambio: string } | { ok: false; error: "conflicto" | "no_encontrado" | "datos" | "sin_permiso"; mensaje: string };
type Aplicado = { estado: Partial<Final>; aviso: string; cambio: string; motivo?: string };
const no = (mensaje: string, error: Extract<Resultado, { ok: false }>["error"] = "datos"): Resultado => ({ ok: false, error, mensaje });
const YA_NO = "Esa ciudad o esa persona ya no está donde la viste. Recarga la página.", CONFLICTO = "Alguien hizo un cambio mientras tanto y no guardamos el tuyo. Recarga la página para ver lo último.";
const sin = <T,>(o: Record<string, T>, k: string): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
const HISTORIAL = 500;

export async function cambiar(fuente: Fuente, alcance: Alcance, permisos: Permisos, actor: Actor, a: AccionFinal, ahora = Date.now()): Promise<Resultado> {
  if (!permisos.gestiona || (a.accion === "reabrir" && !permisos.reabre)) return no("Tu usuario no tiene permiso para hacer esto.", "sin_permiso");
  const c = await contexto(fuente, ahora);
  if (c.estado.revision !== a.revision) return no(CONFLICTO, "conflicto");
  if (a.accion === "confirmar") return confirmar(c, alcance, actor, a, ahora);
  const r = await aplicar(c, fuente, alcance, actor, a, ahora);
  if ("ok" in r) return r;
  const marca = { por: actor.nombre, usuarioId: actor.id, en: new Date(ahora) };
  const estado: Final = { ...c.estado, ...r.estado, historial: [...c.estado.historial, { ...marca, que: r.cambio, ...(r.motivo ? { motivo: r.motivo } : {}) }].slice(-HISTORIAL) };
  if (!(await guardarFinal(estado))) return no(CONFLICTO, "conflicto");
  if (a.accion === "reabrir") await borrarResultado([c.estado.confirmadas[a.lugar]!.resultado]);
  return { ok: true, aviso: r.aviso, cambio: r.cambio };
}

type Simple = Exclude<AccionFinal, { accion: "confirmar" }>;
async function aplicar(c: Contexto, fuente: Fuente, alcance: Alcance, actor: Actor, a: Simple, ahora: number): Promise<Aplicado | Resultado> {
  const { estado } = c, marca = { por: actor.nombre, usuarioId: actor.id, en: new Date(ahora) };
  if (a.accion === "mano" || a.accion === "quitarMano") return aMano(c, alcance, marca, a);
  const x = a.lugar === null ? null : (visible(alcance, a.lugar) && c.ciudades.find((y) => y.lugar.id === a.lugar)) || undefined;
  if (x === undefined) return no(YA_NO, "no_encontrado");
  if (x?.confirmada && a.accion !== "reabrir") return no(`${x.lugar.nombre} ya está confirmada. Para cambiarla, primero hay que reabrirla.`, "conflicto");
  const en = x ? ` en ${x.lugar.nombre}` : "", id = x?.lugar.id ?? "", nombre = x?.lugar.nombre ?? "la fórmula general";

  if (a.accion === "porcentajes" || a.accion === "puntos" || a.accion === "reglas") {
    if (!x && !cubreTodo(alcance)) return no("La fórmula general la cambia quien tiene los cuatro países a cargo.", "sin_permiso");
    if (x && x.origen !== "propia") return no(`Primero crea una fórmula propia para ${nombre}.`, "conflicto");
    const antes = x ? x.formula : generalDe(estado), nueva: Formula = { ...antes, ...(a.accion === "porcentajes" ? a.valor : { [a.accion]: a.valor }) };
    const error = errorFormula({ extras: a.accion === "porcentajes" ? nueva.extras : [], puntos: a.accion === "puntos" ? nueva.puntos : [] }, c.preguntas, x ? [x.lugar.pais] : PAISES);
    if (error) return no(error);
    const que = { porcentajes: "los porcentajes", puntos: "los puntos adicionales", reglas: "las reglas" }[a.accion];
    return { estado: x ? { propias: { ...estado.propias, [id]: nueva } } : { general: nueva }, aviso: `Guardamos ${que}${en}. El resultado ya ${a.accion === "reglas" ? "las" : "los"} usa.`, cambio: `cambió ${que} de ${nombre}${a.accion === "porcentajes" ? `: ${textoCriterios(nueva)}` : ""}` };
  }
  if (!x) return no(YA_NO, "no_encontrado");
  switch (a.accion) {
    case "crearPropia":
      if (x.origen === "propia") return no(CONFLICTO, "conflicto");
      return { estado: { propias: { ...estado.propias, [id]: generalDe(estado) } }, aviso: `${nombre} ya tiene su propia fórmula. Empieza igual a la general.`, cambio: `creó una fórmula propia para ${nombre}` };
    case "usarGeneral":
      if (x.origen !== "propia") return no(CONFLICTO, "conflicto");
      return { estado: { propias: sin(estado.propias, id) }, aviso: `${nombre} vuelve a usar la fórmula general.`, cambio: `${nombre} volvió a la fórmula general` };
    case "cupos": {
      const error = errorCupos(a.valor), dados = [...x.sel, ...x.esp].filter((f) => estado.manos[f.id]?.da === "si").length;
      if (error) return no(error);
      if (dados > a.valor.q) return no(`Hay ${cuantas(dados, "cupo dado", "cupos dados")} a mano en ${nombre}. Quita alguno antes de bajar los cupos.`);
      return { estado: { cupos: { ...estado.cupos, [id]: a.valor } }, aviso: x.cupos ? `Guardamos los cupos de ${nombre}.` : `${nombre} quedó con ${cuantas(a.valor.q, "cupo", "cupos")}.`, cambio: `cambió los cupos de ${nombre}: ${a.valor.q}; mínimos ${a.valor.muj}/${a.valor.nb}/${a.valor.col}/${a.valor.bac}` };
    }
    case "quitarCupos":
      if (!x.cupos) return no(CONFLICTO, "conflicto");
      return { estado: { cupos: sin(estado.cupos, id) }, aviso: `Quitaste los cupos de ${nombre}.`, cambio: `quitó los cupos de ${nombre}` };
    case "empate": {
      const e = x.empate, elegidos = [...new Set(a.elegidos)];
      if (!e || elegidos.some((i) => !e.entre.includes(i))) return no(CONFLICTO, "conflicto");
      if (elegidos.length !== e.cupos) return no(`Elige ${cuantas(e.cupos, "persona", "personas")}.`);
      return { estado: { empates: { ...estado.empates, [id]: [...(estado.empates[id] ?? []), { ...marca, entre: e.entre, elegidos, motivo: a.motivo }] } }, aviso: `Guardamos la decisión sobre el empate en ${nombre}.`, cambio: `resolvió un empate en ${nombre}: ${elegidos.map((i) => c.gente.get(i)?.radicado ?? "").join(", ")}`, motivo: a.motivo };
    }
    case "meta": {
      if (!x.avisos.includes("meta")) return no(CONFLICTO, "conflicto");
      return { estado: { metas: { ...estado.metas, [id]: { ...marca, que: a.que, faltaba: firmaMetas(x.metas), motivo: a.motivo } } }, aviso: `Guardamos la decisión sobre los mínimos de ${nombre}.`, cambio: `decidió ${a.que === "libre" ? "dejar cupos libres" : "seguir por puntaje"} en ${nombre}`, motivo: a.motivo };
    }
    case "reabrir": {
      if (!x.confirmada) return no(CONFLICTO, "conflicto");
      // Todo el resultado guardado: a quien quedó bajo la nota mínima también se le escribe.
      const todos = [...(await leerResultados([x.confirmada.resultado])).values()].flatMap((l) => l.map((f) => f.id));
      if (await fuente.avisadas(todos)) return no(`No se puede reabrir ${nombre}: ya se enviaron correos o contratos con este resultado.`, "conflicto");
      return { estado: { confirmadas: sin(estado.confirmadas, id) }, aviso: `Reabriste ${nombre}. Confírmala otra vez cuando termines.`, cambio: `reabrió ${nombre}`, motivo: a.motivo };
    }
  }
}

function aMano(c: Contexto, alcance: Alcance, marca: { por: string; usuarioId: string; en: Date }, a: Extract<AccionFinal, { accion: "mano" | "quitarMano" }>): Aplicado | Resultado {
  const x = misCiudades(c, alcance).find((y) => [...y.sel, ...y.esp].some((f) => f.id === a.id)), p = c.gente.get(a.id), { manos } = c.estado;
  if (!x || !p) return no(YA_NO, "no_encontrado");
  if (x.confirmada) return no(`${x.lugar.nombre} ya está confirmada.`, "conflicto");
  if (a.accion === "quitarMano") {
    if (!manos[a.id]) return no(CONFLICTO, "conflicto");
    return { estado: { manos: sin(manos, a.id) }, aviso: `${p.nombre} vuelve al resultado de la fórmula.`, cambio: `quitó un cambio a mano: ${p.radicado}` };
  }
  if (!x.cupos) return no(`Primero define los cupos de ${x.lugar.nombre}.`);
  if (manos[a.id] || x.sel.some((f) => f.id === a.id) === (a.da === "si")) return no(CONFLICTO, "conflicto");
  if (a.da === "si" && [...x.sel, ...x.esp].filter((f) => manos[f.id]?.da === "si").length >= x.cupos.q) return no("Todos los cupos de esta ciudad ya se dieron a mano. Quita uno primero.");
  return { estado: { manos: { ...manos, [a.id]: { ...marca, da: a.da, motivo: a.motivo } } }, aviso: a.da === "si" ? `${p.nombre} tiene un cupo en ${x.lugar.nombre}.` : `${p.nombre} pasó a la lista de espera.`, cambio: `${a.da === "si" ? "dio un cupo a mano" : "pasó a la lista de espera a mano"}: ${p.radicado}`, motivo: a.motivo };
}

/** Primero guarda el resultado de cada ciudad y después las bloquea: si alguien cambió algo mientras tanto, no queda ninguna. */
async function confirmar(c: Contexto, alcance: Alcance, actor: Actor, a: Extract<AccionFinal, { accion: "confirmar" }>, ahora: number): Promise<Resultado> {
  if (c.espera) return no("Todavía no se puede confirmar: faltan las entrevistas.", "conflicto");
  const van = c.ciudades.filter((x) => a.lugares.includes(x.lugar.id) && visible(alcance, x.lugar.id));
  if (van.length !== new Set(a.lugares).size) return no(YA_NO, "no_encontrado");
  if (!van.every(lista) || huellaDe(van) !== a.huella) return no("El resultado cambió desde que lo viste. Recarga la página y revísalo otra vez.", "conflicto");
  const marca = { por: actor.nombre, usuarioId: actor.id, en: new Date(ahora) }, confirmadas: Final["confirmadas"] = { ...c.estado.confirmadas }, ids: ObjectId[] = [];
  const manos = manosDe(c.estado), nombres = van.map((x) => x.lugar.nombre).join(", "), cupos = van.reduce((t, x) => t + x.sel.length, 0);
  let guardo = false;
  try {
    for (const x of van) {
      const resultado = new ObjectId(), bajo = calcular(x.formula, x.cupos, { manos, empates: [] }, [...c.gente.values()].filter((p) => p.lugar === x.lugar.id)).bajo;
      ids.push(resultado);
      await guardarResultado(resultado, x.lugar.id, ([["sel", x.sel], ["esp", x.esp], ["bajo", bajo]] as const).flatMap(([grupo, l]) => l.map((f, i): FilaGuardada => ({ ...f, grupo, puesto: i + 1 }))));
      confirmadas[x.lugar.id] = { ...marca, formula: x.formula, propia: x.propia, cupos: x.cupos!, resultado, libres: x.libres, sel: x.sel.length, esp: x.esp.length };
    }
    guardo = await guardarFinal({ ...c.estado, confirmadas, historial: [...c.estado.historial, { ...marca, que: `confirmó ${nombres}` }].slice(-HISTORIAL) });
  } finally {
    if (!guardo) await borrarResultado(ids);
  }
  if (!guardo) return no(CONFLICTO, "conflicto");
  return { ok: true, aviso: `Confirmaste ${van.length === 1 ? nombres : cuantas(van.length, "ciudad", "ciudades")} con ${cuantas(cupos, "cupo", "cupos")}. No se envió ningún correo.`, cambio: `confirmó ${nombres}: ${cupos} con cupo` };
}

// ---------- Para otros ----------

export type Confirmado = { lugar: string; sel: string[]; esp: string[]; bajo: string[] };
/** Lo confirmado, por ciudad. Lo usan los correos, la ficha y los contratos. */
export async function confirmado(): Promise<Confirmado[]> {
  const e = await leerFinal(), r = await leerResultados(Object.values(e.confirmadas).map((c) => c.resultado));
  return Object.entries(e.confirmadas).map(([lugar, c]) => { const l = r.get(c.resultado.toHexString()) ?? [], de = (g: string) => l.filter((f) => f.grupo === g).map((f) => f.id); return { lugar, sel: de("sel"), esp: de("esp"), bajo: de("bajo") }; });
}
/** Lo confirmado, persona por persona y en orden, para los contratos. `reservado`: el total solo lo ve quien ve datos sensibles. */
export async function confirmadas(preguntas: readonly Pregunta[]): Promise<{ lugar: string; confirmacion: string; en: Date; cupos: Cupos; sel: FilaGuardada[]; esp: FilaGuardada[]; reservado: boolean }[]> {
  const e = await leerFinal(), r = await leerResultados(Object.values(e.confirmadas).map((c) => c.resultado));
  return Object.entries(e.confirmadas).map(([lugar, c]) => {
    const confirmacion = c.resultado.toHexString(), l = r.get(confirmacion) ?? [];
    return { lugar, confirmacion, en: c.en, cupos: c.cupos, sel: l.filter((f) => f.grupo === "sel"), esp: l.filter((f) => f.grupo === "esp"), reservado: totalReservado(c.formula, preguntas) };
  });
}
/** El resultado de una persona, para su ficha. null: su ciudad no está confirmada, o no llegó a las entrevistas. */
export async function confirmadoDe(id: string): Promise<{ grupo: Grupo; por: string; en: number } | null> {
  const l = await gruposDe(id);
  if (!l.length) return null;
  const c = Object.values((await leerFinal()).confirmadas).flatMap((x) => { const g = l.find((y) => y.resultado.equals(x.resultado)); return g ? [{ grupo: g.grupo, por: x.por, en: x.en.getTime() }] : []; })[0];
  return c ?? null;
}
