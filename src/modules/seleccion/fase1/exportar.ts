// Archivo con el resultado de la fase 1. No lleva género, poblaciones ni las respuestas de cada criterio.
import "server-only";
import ExcelJS from "exceljs";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { celdaCsv, celdaSegura } from "@/shared/security/exportacion";
import type { FilaExportada } from "./service";

const COLUMNAS: { titulo: string; ancho: number; valor: (f: FilaExportada) => string | number }[] = [
  { titulo: "Número de inscripción", ancho: 22, valor: (f) => f.persona.radicado },
  { titulo: "Nombres", ancho: 22, valor: (f) => f.persona.nombres },
  { titulo: "Apellidos", ancho: 22, valor: (f) => f.persona.apellidos },
  { titulo: "Correo", ancho: 30, valor: (f) => f.persona.correo },
  { titulo: "País", ancho: 12, valor: (f) => NOMBRE_PAIS[f.persona.pais] },
  { titulo: "Ciudad", ancho: 20, valor: (f) => f.ciudad },
  { titulo: "Puntaje", ancho: 10, valor: (f) => f.puntos },
  { titulo: "Decisión", ancho: 12, valor: (f) => (f.pasa ? "Pasa" : "No pasa") },
  { titulo: "Motivo", ancho: 46, valor: (f) => f.motivo },
  { titulo: "Cambiada a mano", ancho: 16, valor: (f) => (f.aMano ? "Sí" : "No") },
];

export function resultadoCsv(filas: FilaExportada[]): string {
  const texto = (v: string | number) => celdaCsv(typeof v === "number" ? String(v).replace(".", ",") : v, ";");
  return `\uFEFF${[COLUMNAS.map((c) => texto(c.titulo)), ...filas.map((f) => COLUMNAS.map((c) => texto(c.valor(f))))].map((l) => l.join(";")).join("\r\n")}\r\n`;
}

export async function resultadoXlsx(filas: FilaExportada[]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Convocatoria Jóvenes creaTIvos";
  const hoja = libro.addWorksheet("Fase 1", { views: [{ state: "frozen", ySplit: 1 }] });
  hoja.columns = COLUMNAS.map((c, i) => ({ header: c.titulo, key: `c${i}`, width: c.ancho }));
  hoja.getRow(1).font = { bold: true };
  for (const f of filas) hoja.addRow(COLUMNAS.map((c) => celdaSegura(c.valor(f))));
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNAS.length } };
  return Buffer.from(await libro.xlsx.writeBuffer());
}
