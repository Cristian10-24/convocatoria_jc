// Programación de un país desde el panel («Países y fechas»): modo, apertura, cierre y límite de la prórroga.
// Funciones puras: las usan el servidor (qué se acepta), las páginas públicas (qué se muestra) y el panel (qué avisar
// antes de guardar). Las fechas se guardan como las escribe la persona, en la hora local del país (AAAA-MM-DDTHH:MM).
import { z } from "zod";
import { NOMBRE_PAIS, type PaisSlug } from "./paises";

/** Desfase horario de cada país. Ninguno tiene horario de verano, así que basta un valor fijo. */
export const DESFASE_PAIS: Record<PaisSlug, string> = { col: "-05:00", ecu: "-05:00", pan: "-05:00", uy: "-03:00" };
/** Para mostrar horas con Intl. */
export const ZONA_PAIS: Record<PaisSlug, string> = { col: "America/Bogota", ecu: "America/Guayaquil", pan: "America/Panama", uy: "America/Montevideo" };

export const MODOS = ["pronto", "programada", "abierta", "pausada", "cerrada"] as const;
export type Modo = (typeof MODOS)[number];
/** Lo que de verdad pasa ahora: "programada" pasa sola a "abierta", y "abierta" a "prorroga" o "cerrada". */
export type FasePais = Modo | "prorroga";

const FORMA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/** Fecha y hora local que existe de verdad (descarta 2027-02-30). */
export const esLocal = (v: string): boolean => {
  if (!FORMA.test(v)) return false;
  const ms = Date.parse(`${v}:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 16) === v;
};
const Local = z.string().refine(esLocal, "Escribe una fecha y una hora válidas.");

export const Programacion = z.object({
  modo: z.enum(MODOS), abre: Local.optional(), cierra: Local.optional(), prorroga: Local.optional(),
  /** Un solo correo por inscripción: el formulario rechaza un correo que ya esté en otra. Sin valor, se permite compartirlo. */
  correoUnico: z.boolean().optional(),
});
export type Programacion = z.infer<typeof Programacion>;
export type CampoFecha = "abre" | "cierra" | "prorroga";

/** Instante (ms) de una hora local del país. */
export const instante = (local: string, pais: PaisSlug): number => Date.parse(`${local}:00${DESFASE_PAIS[pais]}`);
/** Como `instante`, para un límite: 11:59 p. m. incluye ese último minuto, así que termina justo a la medianoche. */
export const limite = (local: string, pais: PaisSlug): number => instante(local, pais) + (local.endsWith("T23:59") ? 60_000 : 0);

const desfaseMs = (pais: PaisSlug) => Date.parse("2000-01-01T00:00:00Z") - Date.parse(`2000-01-01T00:00:00${DESFASE_PAIS[pais]}`);
/** Hora local del país para un instante (se descartan los segundos). */
export const aLocal = (ms: number, pais: PaisSlug): string => new Date(ms + desfaseMs(pais)).toISOString().slice(0, 16);
/** Inversa de `limite`: la medianoche se escribe como las 11:59 p. m. del día anterior. */
export function limiteALocal(ms: number, pais: PaisSlug): string {
  const local = aLocal(ms, pais);
  return local.endsWith("T00:00") ? aLocal(ms - 60_000, pais) : local;
}

export type Instantes = { abreEn?: number; cierraEn?: number; prorrogaHasta?: number };
export function instantes(p: Programacion, pais: PaisSlug): Instantes {
  return {
    abreEn: p.abre ? instante(p.abre, pais) : undefined,
    cierraEn: p.cierra ? limite(p.cierra, pais) : undefined,
    prorrogaHasta: p.cierra && p.prorroga ? limite(p.prorroga, pais) : undefined,
  };
}

export function faseDe(p: Programacion, pais: PaisSlug, ahora: number): FasePais {
  if (p.modo !== "abierta" && p.modo !== "programada") return p.modo;
  const { abreEn, cierraEn, prorrogaHasta } = instantes(p, pais);
  // Una programada sin fecha no se abre sola.
  if (p.modo === "programada" && (abreEn === undefined || ahora < abreEn)) return "programada";
  if (cierraEn === undefined || ahora < cierraEn) return "abierta";
  return prorrogaHasta !== undefined && ahora < prorrogaHasta ? "prorroga" : "cerrada";
}

/** Próximo momento en que la fase cambia sola, si lo hay. */
export function proximoCambio(p: Programacion, pais: PaisSlug, ahora: number): { campo: CampoFecha; en: number } | null {
  const { abreEn, cierraEn, prorrogaHasta } = instantes(p, pais);
  const fase = faseDe(p, pais, ahora);
  if (fase === "programada" && abreEn !== undefined) return { campo: "abre", en: abreEn };
  if (fase === "abierta" && cierraEn !== undefined) return { campo: "cierra", en: cierraEn };
  if (fase === "prorroga" && prorrogaHasta !== undefined) return { campo: "prorroga", en: prorrogaHasta };
  return null;
}

/**
 * Ajusta lo que la persona pidió a lo que ocurre ahora: al abrir ya, la apertura es este momento; al cerrar a mano, el
 * cierre es este momento y no queda prórroga.
 */
export function normalizar(nueva: Programacion, anterior: Programacion, pais: PaisSlug, ahora: number): Programacion {
  const p: Programacion = { modo: nueva.modo };
  for (const k of ["abre", "cierra", "prorroga"] as const) if (nueva[k]) p[k] = nueva[k];
  if (nueva.correoUnico) p.correoUnico = true;
  const antes = faseDe(anterior, pais, ahora);
  const recibia = antes === "abierta" || antes === "pausada" || antes === "prorroga";
  if (p.modo === "abierta" && (!recibia || (p.abre && instante(p.abre, pais) > ahora))) p.abre = aLocal(ahora, pais);
  if (p.modo === "cerrada" && recibia) {
    if (!p.cierra || limite(p.cierra, pais) > ahora) p.cierra = aLocal(ahora, pais);
    delete p.prorroga;
  }
  return p;
}

/** Problemas de una programación ya normalizada, por campo. Vacío = se puede guardar. */
export function erroresDe(p: Programacion, pais: PaisSlug, ahora: number): Partial<Record<CampoFecha, string>> {
  const r: Partial<Record<CampoFecha, string>> = {};
  const { abreEn, cierraEn } = instantes(p, pais);
  const prorrogaEn = p.prorroga ? limite(p.prorroga, pais) : undefined;
  if (p.modo === "programada" && abreEn === undefined) r.abre = "Elige cuándo abre el país.";
  else if (p.modo === "programada" && abreEn! <= ahora) r.abre = "La apertura debe ser una fecha futura. Para abrir ya, elige «Abierta».";
  // «Muy pronto» no abre solo ni muestra cuenta regresiva: guardar ahí una apertura haría creer que quedó programada.
  else if (p.modo === "pronto" && abreEn !== undefined) r.abre = "Con «Muy pronto» el país no se abre en esta fecha ni muestra la cuenta regresiva. Elige «Programada» o deja el campo vacío.";
  const conOrden = p.modo === "programada" || p.modo === "abierta" || p.modo === "pausada";
  if (conOrden && cierraEn !== undefined && abreEn !== undefined && cierraEn <= abreEn) r.cierra = `El cierre debe ser después de la apertura (${fechaHora(p.abre!)}).`;
  // Un cierre que ya pasó solo tiene sentido si queda prórroga por delante.
  else if (p.modo === "abierta" && cierraEn !== undefined && cierraEn <= ahora && !(prorrogaEn !== undefined && prorrogaEn > ahora)) r.cierra = "Esa fecha ya pasó. Elige una futura o deja el campo vacío.";
  if (prorrogaEn !== undefined && cierraEn === undefined) r.prorroga = "Para dar prórroga, primero pon la fecha de cierre.";
  else if (prorrogaEn !== undefined && !r.cierra && prorrogaEn <= cierraEn!) r.prorroga = "La prórroga debe terminar después del cierre.";
  return r;
}

// ---------- Textos ----------
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NB = "\u00a0";

/** "8:00 a. m." (con espacios que no se parten). */
export function horaDe(local: string): string {
  const [h, m] = local.slice(11).split(":").map(Number) as [number, number];
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}${NB}${h < 12 ? "a." : "p."}${NB}m.`;
}
/** "15 ene 2027, 8:00 a. m." */
export const fechaHora = (local: string): string => `${Number(local.slice(8, 10))} ${MES[Number(local.slice(5, 7)) - 1]} ${local.slice(0, 4)}, ${horaDe(local)}`;
/** "15 de enero" */
export const diaDe = (local: string): string => `${Number(local.slice(8, 10))} de ${MES_LARGO[Number(local.slice(5, 7)) - 1]}`;
/** "Colombia", "Colombia y Panamá", "Colombia, Ecuador y Panamá". */
export const listaPaises = (paises: readonly PaisSlug[]): string => paises.map((p) => NOMBRE_PAIS[p]).join(", ").replace(/, ([^,]*)$/, " y $1");
