// Archivo con el resultado de la selección final. Solo lo descarga Administración, que también ve el detalle del puntaje.
import "server-only";
import ExcelJS from "exceljs";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { celdaCsv, celdaSegura } from "@/shared/security/exportacion";
import type { Fila } from "./calculo";
import { totalReservado } from "./config";
import { razonDe, type Ciudad, type Contexto } from "./service";

type Celda = string | number;
type Linea = { x: Ciudad; f: Fila; puesto: number; c: Contexto };
const COLUMNAS: { titulo: string; ancho: number; valor: (l: Linea) => Celda }[] = [
  { titulo: "País", ancho: 12, valor: (l) => NOMBRE_PAIS[l.x.lugar.pais] },
  { titulo: "Ciudad", ancho: 22, valor: (l) => l.x.lugar.nombre },
  { titulo: "Resultado", ancho: 16, valor: (l) => (l.f.por ? "Con cupo" : "Lista de espera") },
  { titulo: "Puesto", ancho: 10, valor: (l) => l.puesto },
  { titulo: "Número de inscripción", ancho: 22, valor: (l) => l.c.gente.get(l.f.id)?.radicado ?? "" },
  { titulo: "Nombre", ancho: 34, valor: (l) => l.c.gente.get(l.f.id)?.nombre ?? "" },
  { titulo: "Estudios", ancho: 14, valor: (l) => (l.f.bac ? "Bachiller" : l.f.col ? "Colegio" : "") },
  { titulo: "Nota académica (0 a 100)", ancho: 20, valor: (l) => l.f.partes.nota?.valor ?? "" },
  { titulo: "Prueba (0 a 100)", ancho: 16, valor: (l) => l.f.partes.pru?.valor ?? "" },
  { titulo: "Entrevista (0 a 100)", ancho: 18, valor: (l) => Math.round((l.f.partes.ent?.valor ?? 0) * 10) / 10 },
  { titulo: "Otros criterios", ancho: 40, valor: (l) => l.x.formula.extras.map((e) => `${e.nombre}: ${l.f.partes[e.id]?.valor ?? 0}`).join("; ") },
  { titulo: "Con los porcentajes", ancho: 18, valor: (l) => l.f.base },
  { titulo: "Puntos adicionales", ancho: 18, valor: (l) => l.f.extra },
  { titulo: "Puntaje final", ancho: 14, valor: (l) => l.f.total },
  { titulo: "Razón", ancho: 44, valor: (l) => razonDe(l.x, l.f, l.c.estado.manos[l.f.id], true, totalReservado(l.x.formula, l.c.preguntas)) },
  { titulo: "Motivo del cambio a mano", ancho: 44, valor: (l) => l.c.estado.manos[l.f.id]?.motivo ?? "" },
  { titulo: "Ciudad confirmada", ancho: 18, valor: (l) => (l.x.confirmada ? "Sí" : "No") },
];
export const lineasDe = (c: Contexto, ciudades: readonly Ciudad[]): Linea[] => ciudades.flatMap((x) => [x.sel, x.esp].flatMap((l) => l.map((f, i) => ({ x, f, puesto: i + 1, c }))));

export function aCsv(lineas: readonly Linea[]): string {
  const texto = (v: Celda) => celdaCsv(typeof v === "number" ? String(v).replace(".", ",") : v, ";");
  return `\uFEFF${[COLUMNAS.map((k) => texto(k.titulo)), ...lineas.map((l) => COLUMNAS.map((k) => texto(k.valor(l))))].map((l) => l.join(";")).join("\r\n")}\r\n`;
}
export async function aXlsx(lineas: readonly Linea[]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Convocatoria Jóvenes creaTIvos";
  const hoja = libro.addWorksheet("Selección final", { views: [{ state: "frozen", ySplit: 1 }] });
  hoja.columns = COLUMNAS.map((k, i) => ({ header: k.titulo, key: `c${i}`, width: k.ancho, style: { alignment: { vertical: "top" as const, wrapText: k.ancho >= 40 } } }));
  hoja.getRow(1).font = { bold: true };
  for (const l of lineas) hoja.addRow(COLUMNAS.map((k) => celdaSegura(k.valor(l))));
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNAS.length } };
  return Buffer.from(await libro.xlsx.writeBuffer());
}
