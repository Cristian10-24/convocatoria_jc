// Archivos de la fase 2: las respuestas para analizarlas por fuera, sin datos personales salvo que se pidan, y el resultado.
import "server-only";
import ExcelJS from "exceljs";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { celdaCsv, celdaSegura } from "@/shared/security/exportacion";
import type { DatoPersona } from "./config";
import type { RespuestaExportada, ResultadoExportado } from "./service";

type Celda = string | number;
type Columna<T> = { titulo: string; ancho: number; valor: (f: T) => Celda };

function edad(nacimiento: string, hoy: Date): number {
  const [a, m, d] = nacimiento.split("-").map(Number) as [number, number, number], h = hoy.toISOString().slice(0, 10).split("-").map(Number) as [number, number, number];
  return h[0] - a - (h[1] < m || (h[1] === m && h[2] < d) ? 1 : 0);
}
const DATOS = (hoy: Date): Record<DatoPersona, Columna<RespuestaExportada>[]> => ({
  nombre: [{ titulo: "Nombres", ancho: 22, valor: (f) => f.persona.nombres }, { titulo: "Apellidos", ancho: 22, valor: (f) => f.persona.apellidos }],
  edad: [{ titulo: "Edad", ancho: 8, valor: (f) => edad(f.persona.fechaNacimiento, hoy) }],
  pais: [{ titulo: "País", ancho: 12, valor: (f) => NOMBRE_PAIS[f.persona.pais] }],
  ciudad: [{ titulo: "Ciudad", ancho: 20, valor: (f) => f.persona.ciudad }],
});
/** Las columnas «Cumple» y «Motivo» van vacías: el mismo archivo se llena y se vuelve a subir. */
export const columnasRespuestas = (datos: readonly DatoPersona[], preguntas: readonly string[], hoy = new Date()): Columna<RespuestaExportada>[] => [
  { titulo: "Número de inscripción", ancho: 22, valor: (f) => f.persona.radicado },
  ...datos.flatMap((d) => DATOS(hoy)[d]),
  { titulo: `Respuesta 1${preguntas[0] ? `. ${preguntas[0]}` : ""}`, ancho: 70, valor: (f) => f.respuestas.a },
  { titulo: `Respuesta 2${preguntas[1] ? `. ${preguntas[1]}` : ""}`, ancho: 70, valor: (f) => f.respuestas.b },
  { titulo: "Cumple", ancho: 12, valor: () => "" },
  { titulo: "Motivo", ancho: 40, valor: () => "" },
];
export const COLUMNAS_RESULTADO: Columna<ResultadoExportado>[] = [
  { titulo: "Número de inscripción", ancho: 22, valor: (f) => f.persona.radicado },
  { titulo: "Nombres", ancho: 22, valor: (f) => f.persona.nombres },
  { titulo: "Apellidos", ancho: 22, valor: (f) => f.persona.apellidos },
  { titulo: "Correo", ancho: 30, valor: (f) => f.persona.correo },
  { titulo: "País", ancho: 12, valor: (f) => NOMBRE_PAIS[f.persona.pais] },
  { titulo: "Ciudad", ancho: 20, valor: (f) => f.persona.ciudad },
  { titulo: "Puntaje de la prueba", ancho: 20, valor: (f) => f.puntos ?? "" },
  { titulo: "Decisión", ancho: 12, valor: (f) => (f.pasa ? "Pasa" : "No pasa") },
  { titulo: "Motivo", ancho: 46, valor: (f) => f.motivo },
  { titulo: "Cambiada a mano", ancho: 16, valor: (f) => (f.aMano ? "Sí" : "No") },
];

export function aCsv<T>(columnas: Columna<T>[], filas: T[]): string {
  const texto = (v: Celda) => celdaCsv(typeof v === "number" ? String(v).replace(".", ",") : v, ";");
  return `\uFEFF${[columnas.map((c) => texto(c.titulo)), ...filas.map((f) => columnas.map((c) => texto(c.valor(f))))].map((l) => l.join(";")).join("\r\n")}\r\n`;
}
export async function aXlsx<T>(hojaNombre: string, columnas: Columna<T>[], filas: T[]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Convocatoria Jóvenes creaTIvos";
  const hoja = libro.addWorksheet(hojaNombre, { views: [{ state: "frozen", ySplit: 1 }] });
  hoja.columns = columnas.map((c, i) => ({ header: c.titulo, key: `c${i}`, width: c.ancho, style: c.ancho >= 40 ? { alignment: { wrapText: true, vertical: "top" as const } } : { alignment: { vertical: "top" as const } } }));
  hoja.getRow(1).font = { bold: true };
  for (const f of filas) hoja.addRow(columnas.map((c) => celdaSegura(c.valor(f))));
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };
  return Buffer.from(await libro.xlsx.writeBuffer());
}
