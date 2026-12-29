// La hoja para calificar en papel: qué lleva y cuánto mide cada parte. La usan la vista para imprimir y el PDF, así salen iguales.
// Siempre cabe en una página carta horizontal: el alto de las filas se reparte según cuántas personas hay.
import { citaHora, tramos, turnoDe } from "./agenda";
import { cuando, enumerar, horaLegible, nombrePanel, NOMBRE_PUESTO, PUESTOS, type Config, type Jornada, type Persona, type Puesto } from "./config";

export type FilaHoja = { nombres: string; apellidos: string; grado: string; correo: string; celular: string; grupo: string; cita: string; /** Turnos alternados en gris. */ gris: boolean };
export type Hoja = { panel: number; puesto: Puesto; titulo: string; detalle: string; de: string; v: number; pie: string; filas: FilaHoja[]; preguntas: string[] };

export type QueImprimir = { que: "jor" | "pan" | "uno"; panel: number; puesto: Puesto };
export function hojasDe(j: Jornada, q: QueImprimir): { p: number; puesto: Puesto }[] {
  const todas = j.paneles.flatMap((_, p) => PUESTOS.map((puesto) => ({ p, puesto })));
  return q.que === "jor" ? todas.filter(({ p }) => j.paneles[p]!.turnos.some((t) => t.length)) : todas.filter((x) => x.p === q.panel && (q.que === "pan" || x.puesto === q.puesto));
}
/** `cuandoSale`: la fecha y la hora en que se hizo. El correo y el celular van solo en la hoja del Soporte. */
export function armarHoja(j: Jornada, p: number, puesto: Puesto, c: Config, personas: ReadonlyMap<string, Persona>, jurado: (id: string) => string, cuandoSale: string): Hoja {
  const panel = j.paneles[p]!, T = tramos(c, j.hora), sop = puesto === "sop";
  let par = 0;
  const filas = panel.turnos.flatMap((ids, i): FilaHoja[] => {
    const l = ids.flatMap((id) => personas.get(id) ?? []);
    if (l.length) par++;
    return l.map((x) => ({ nombres: x.nombres, apellidos: x.apellidos, grado: x.grado, correo: sop ? x.correo : "", celular: sop ? x.celular : "", grupo: turnoDe(j, p, i + 1), cita: horaLegible(citaHora(c, T[i]!.hora)), gris: par % 2 === 1 }));
  });
  return {
    panel: p, puesto, titulo: `TABLA DE PUNTUACIÓN · ${j.codigo} · ${nombrePanel(p).toUpperCase()}`, detalle: `${cuando(j)}${panel.enlace ? ` · ${panel.enlace.replace(/^https:\/\//, "")}` : ""}`, de: `${NOMBRE_PUESTO[puesto]}: ${enumerar(panel.equipo[puesto].map(jurado))}`,
    v: panel.v, pie: `Versión ${panel.v} · ${cuandoSale} · ${filas.length} ${filas.length === 1 ? "persona" : "personas"}`, filas, preguntas: c.preguntas.map((q) => q.texto),
  };
}
export const ESCALA_HOJA = "5 Excelente · 4 Bueno · 3 Regular · 2 Mal · 1 Muy mal";

/** Medidas en milímetros. Carta horizontal, con 8 de margen. */
export const PAGINA = { ancho: 279.4, alto: 215.9, margen: 8, cabeza: 17, titulos: 6, pie: 20 } as const;
export const UTIL = PAGINA.ancho - 2 * PAGINA.margen;
export type Columna = { titulo: string; ancho: number; dato?: keyof FilaHoja; fuerte?: boolean; centro?: boolean; total?: boolean };
export function columnasDe(puesto: Puesto): Columna[] {
  const l: Columna[] = [
    { titulo: "NOMBRES", ancho: puesto === "sop" ? 32 : 40, dato: "nombres", fuerte: true }, { titulo: "APELLIDOS", ancho: puesto === "sop" ? 34 : 42, dato: "apellidos", fuerte: true }, ...(puesto === "sop" ? [{ titulo: "EMAIL", ancho: 46, dato: "correo" as const }] : []), { titulo: "GRADO", ancho: 17, dato: "grado" },
    ...(puesto === "sop" ? [{ titulo: "CELULAR", ancho: 27, dato: "celular" as const }] : []), { titulo: "GRUPO", ancho: 18, dato: "grupo" }, { titulo: "CITA", ancho: 19, dato: "cita" },
    ...["P1", "P2", "P3"].map((titulo) => ({ titulo, ancho: 10.5, centro: true })), { titulo: "TOTAL", ancho: 13, centro: true, total: true }, ...(puesto === "cap" ? [{ titulo: "DISPONIBILIDAD", ancho: 42 }] : []),
  ];
  return [...l, { titulo: "COMENTARIOS", ancho: UTIL - l.reduce((n, c) => n + c.ancho, 0) }];
}
/** Alto de cada fila: lo que quepa, sin pasar de 7 mm. */
export const altoFila = (filas: number): number => Math.min(7, (PAGINA.alto - 2 * PAGINA.margen - PAGINA.cabeza - PAGINA.titulos - PAGINA.pie) / Math.max(1, filas));
/** Tamaño de la letra de las filas, en puntos. */
export const letraFila = (filas: number): number => Math.min(9, altoFila(filas) * 2.834 * 0.74);
/**
 * Tamaño en puntos de un dato: un correo o un nombre largo va en letra más pequeña, porque cortado no sirve. `0.56` y `0.5` es lo
 * que ocupa en promedio cada letra, en negrita y normal.
 */
export function letraDato(c: Columna, texto: string, filas: number): number {
  const base = letraFila(filas) * (c.dato === "correo" ? 0.86 : 1);
  return c.dato === "correo" || c.fuerte ? Math.min(base, Math.max(4, ((c.ancho - 2) * 2.834) / (Math.max(1, texto.length) * (c.fuerte ? 0.56 : 0.5)))) : base;
}
