// Revisión de los archivos de resultados y de valoraciones antes de guardar. Funciones puras: deciden qué filas entran y
// explican las que no. Ante la duda una fila no entra.
import type { Tabla } from "../accesos/archivo";
import { MAX_MOTIVO, type Falla, type RelacionArchivo, type TipoFalla } from "./archivos";

export const plano = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** Un documento o un número de inscripción, sin puntos, espacios ni guiones. */
export const clavePersona = (t: string): string => plano(t).replace(/^'/, "").replace(/[^a-z0-9]/g, "");

export type Contexto = {
  /** A quién se refiere el texto. Más de una persona: no se puede saber. */
  buscar: (texto: string) => ReadonlySet<string>;
  repetidas: ReadonlySet<string>;
  /** El número de inscripción existe, aunque no esté en la fase 2. */
  existe: (texto: string) => boolean;
};
type Leida<V> = { fila: number; persona: string; texto: string; id: string; valor: V };
type Lectura<V> = { valor: V } | { error: string };

/** Lo común: encontrar a la persona de cada fila y leer su valor. */
function leerFilas<V>(tabla: Tabla, r: RelacionArchivo, valorEn: string, ctx: Contexto, leer: (texto: string) => Lectura<V>, vale: (id: string) => string | null = () => null) {
  const buenas: (Leida<V> & { celdas: Tabla["filas"][number]["celdas"] })[] = [], fallas: Falla[] = [];
  for (const f of tabla.filas) {
    const celda = (c: string) => { const i = r.columnas[c]; return i === null || i === undefined ? undefined : f.celdas[i]; };
    const persona = celda("persona")?.texto ?? "", v = celda(valorEn), texto = v?.texto ?? "";
    const mal = (tipo: TipoFalla, motivo: string) => { fallas.push({ fila: f.numero, persona: persona.slice(0, 80), valor: texto.slice(0, 60), tipo, motivo, accion: "No se importa" }); };
    if (!persona) { mal("lista", "No dice de quién es"); continue; }
    const ids = ctx.buscar(persona);
    if (ids.size > 1) { mal("lista", "Coincide con más de una persona: usa el número de inscripción"); continue; }
    const [id] = ids;
    if (!id) { mal("lista", ctx.existe(persona) ? "La persona no está en la fase 2" : "No la encontramos en la fase 2"); continue; }
    if (ctx.repetidas.has(id)) { mal("lista", "Está marcada como «Repetida»"); continue; }
    const no = vale(id);
    if (no) { mal("lista", no); continue; }
    const l = v?.alterada ? { error: v.alterada } : leer(texto);
    if ("error" in l) { mal("valor", l.error); continue; }
    buenas.push({ fila: f.numero, persona, texto, id, valor: l.valor, celdas: f.celdas });
  }
  const porId = new Map<string, typeof buenas>();
  for (const b of buenas) porId.set(b.id, [...(porId.get(b.id) ?? []), b]);
  return { porId, fallas };
}
const orden = (a: Falla, b: Falla) => a.fila - b.fila;

// ---------- Resultados ----------

export function leerPuntaje(texto: string, maximo: number): Lectura<number> {
  if (!texto) return { error: "No trae puntaje" };
  if (!/^\d{1,6}([.,]\d{1,6})?$/.test(texto)) return { error: "No es un número" };
  const n = Number(texto.replace(",", "."));
  return n > maximo ? { error: "Es mayor que el máximo" } : { valor: Math.round((n / maximo) * 1000) / 10 };
}

export type Resultados = { entran: { inscripcion: string; puntos: number }[]; repetidas: number; fallas: Falla[] };
export function revisarResultados(tabla: Tabla, r: RelacionArchivo, opcion: string, ctx: Contexto): Resultados {
  const { porId, fallas } = leerFilas(tabla, r, "puntaje", ctx, (t) => leerPuntaje(t, r.maximo ?? 100));
  const entran: Resultados["entran"] = [];
  let repetidas = 0;
  for (const [inscripcion, filas] of porId) {
    const ultima = filas.at(-1)!, elegida = opcion === "alta" ? filas.reduce((a, b) => (b.valor > a.valor ? b : a)) : ultima;
    if (filas.length > 1) {
      repetidas++;
      const iguales = filas.every((f) => f.valor === ultima.valor);
      for (const f of filas) {
        fallas.push({
          fila: f.fila, persona: f.persona, valor: f.texto, tipo: "repetida", motivo: `Está ${filas.length} veces, con ${iguales ? "el mismo puntaje" : "puntajes distintos"}`,
          accion: opcion === "no" ? "No se importa" : f === elegida ? "Se usa esta" : "No se usa",
        });
      }
      if (opcion === "no") continue;
    }
    entran.push({ inscripcion, puntos: elegida.valor });
  }
  return { entran, repetidas, fallas: fallas.sort(orden) };
}

// ---------- Valoraciones ----------

const SI = new Set(["si", "s", "1", "cumple", "verdadero"]), NO = new Set(["no", "n", "0", "no cumple", "falso"]);
export function leerCumple(texto: string): Lectura<boolean> {
  const t = plano(texto).replace(/[.\s]+$/, "").replace(/\s+/g, " ");
  return !t ? { error: "No dice si cumple" } : SI.has(t) ? { valor: true } : NO.has(t) ? { valor: false } : { error: "No es sí ni no" };
}

export type Valoraciones = {
  entran: { inscripcion: string; cumple: boolean; motivo: string; sobreMano?: boolean }[];
  /** Revisadas a mano con otro valor. */
  choques: number;
  /** Ya estaban revisadas a mano con el mismo valor: no cambia nada. */
  iguales: number;
  fallas: Falla[];
};
/** `manos`: lo que el equipo revisó a mano y vale hoy. `respondio`: quienes ya enviaron sus respuestas. */
export function revisarValoraciones(tabla: Tabla, r: RelacionArchivo, opcion: string, ctx: Contexto & { respondio: ReadonlySet<string>; manos: ReadonlyMap<string, boolean> }): Valoraciones {
  const { porId, fallas } = leerFilas(tabla, r, "cumple", ctx, leerCumple, (id) => (ctx.respondio.has(id) ? null : "Todavía no ha respondido las preguntas"));
  const salida: Valoraciones = { entran: [], choques: 0, iguales: 0, fallas };
  const columnaMotivo = r.columnas.motivo ?? null;
  for (const [inscripcion, filas] of porId) {
    const f = filas.at(-1)!;
    if (filas.some((x) => x.valor !== f.valor)) {
      for (const x of filas) fallas.push({ fila: x.fila, persona: x.persona, valor: x.texto, tipo: "repetida", motivo: `Está ${filas.length} veces, con valores distintos`, accion: "No se importa" });
      continue;
    }
    const mano = ctx.manos.get(inscripcion);
    if (mano === f.valor) { salida.iguales++; continue; }
    if (mano !== undefined) salida.choques++;
    if (mano !== undefined && opcion !== "cambiar") continue;
    const motivo = (columnaMotivo === null ? "" : (f.celdas[columnaMotivo]?.texto ?? "")).slice(0, MAX_MOTIVO);
    salida.entran.push({ inscripcion, cumple: f.valor, motivo, ...(mano === undefined ? {} : { sobreMano: true }) });
  }
  fallas.sort(orden);
  return salida;
}
