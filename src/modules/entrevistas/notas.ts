// Qué dicen las tablas de un panel sobre cada persona: totales por puesto, puntaje y qué falta. Funciones puras.
import { enumerar, NOMBRE_PUESTO, PREGUNTAS_POR_PERSONA, PRINCIPALES, TOTAL_MAXIMO, type EstadoPersona, type Puesto } from "./config";

/** Lo que un puesto tiene escrito de una persona. 0: sin nota. */
export type Valores = { p1: number; p2: number; p3: number; com: string; dis: string; pre: "" | "si" | "no" };
export const CAMPOS_NOTA = ["p1", "p2", "p3"] as const;
export type CampoNota = (typeof CAMPOS_NOTA)[number];
export type Campo = keyof Valores;
export const VACIOS: Valores = { p1: 0, p2: 0, p3: 0, com: "", dis: "", pre: "" };
export type DePersona = Partial<Record<Puesto, Valores>>;

export const notasDe = (v: Valores | undefined): number[] => CAMPOS_NOTA.map((k) => v?.[k] ?? 0);
export const sumaDe = (v: Valores | undefined): number => notasDe(v).reduce((a, b) => a + b, 0);
export const completa = (v: Valores | undefined): boolean => notasDe(v).every(Boolean);
/** La asistencia la marca el Soporte; si el panel no tiene, el Capitán. */
export const presenciaDe = (d: DePersona): Valores["pre"] => d.sop?.pre || d.cap?.pre || "";

export type Fila = {
  estado: EstadoPersona; /** Suma de cada puesto principal. */ sumas: [number, number, number]; total: number;
  /** De 0 a 100. Solo con todas las notas. */
  puntaje: number | null; /** De 1 a 5: el promedio que usa la selección final. */ promedio: number | null;
  falta: string; dis: string;
};
/** `paso`: su turno ya terminó. `empezo`: ya empezó. */
export function filaDe(d: DePersona, { empezo, paso }: { empezo: boolean; paso: boolean }): Fila {
  const sumas = PRINCIPALES.map((k) => sumaDe(d[k])) as Fila["sumas"], total = sumas[0] + sumas[1] + sumas[2], lista = PRINCIPALES.every((k) => completa(d[k])), falto = presenciaDe(d) === "no";
  const faltan = PRINCIPALES.flatMap((k) => { const q = notasDe(d[k]).flatMap((n, i) => (n ? [] : [String(i + 1)])); return q.length ? [`${NOMBRE_PUESTO[k]}${q.length === PREGUNTAS_POR_PERSONA ? "" : ` (pregunta ${q.join(" y ")})`}`] : []; });
  const estado: EstadoPersona = falto ? (total ? "duda" : "no") : lista ? "ok" : paso ? "inc" : empezo || total ? "cur" : "pen", vale = estado === "ok";
  return {
    estado, sumas, total, puntaje: vale ? (total / TOTAL_MAXIMO) * 100 : null, promedio: vale ? total / (PRINCIPALES.length * PREGUNTAS_POR_PERSONA) : null, dis: d.cap?.dis ?? "",
    falta: estado === "duda" ? "Marcada como ausente, pero tiene notas" : estado === "inc" ? `Falta ${enumerar(faltan)}` : "",
  };
}

/** Personas a las que les falta algo para que esta tabla se pueda terminar. El Soporte solo marca la asistencia, si no cubre a nadie. */
export function porCompletar<P extends { id: string }>(t: { personas: readonly P[]; notas: Record<string, Valores>; presencia: Record<string, Valores["pre"]>; puesto: Puesto; escribeEn: Puesto }): P[] {
  return t.personas.filter((x) => { const pre = t.presencia[x.id]; return pre !== "no" && ((t.puesto === "sop" && !pre) || (t.escribeEn !== "sop" && !completa(t.notas[x.id]))); });
}
export const NOMBRE_CAMPO: Record<Campo, string> = { p1: "pregunta 1", p2: "pregunta 2", p3: "pregunta 3", com: "comentario", dis: "disponibilidad", pre: "asistencia" };
export function textoValor(campo: Campo, v: string | number): string {
  return campo === "pre" ? (v === "si" ? "presente" : v === "no" ? "no asistió" : "sin marcar") : v === 0 || v === "" ? (campo === "com" ? "vacío" : campo === "dis" ? "sin elegir" : "sin nota") : campo === "com" ? `«${v}»` : String(v);
}
