// Lista para crear los usuarios en la plataforma de la prueba. Trae vacías las columnas Usuario, Contraseña y Enlace: el
// mismo archivo se llena y se sube. Nunca incluye credenciales ya cargadas.
import "server-only";
import ExcelJS from "exceljs";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { celdaCsv, celdaSegura } from "@/shared/security/exportacion";
import type { Persona } from "../tipos";
import { NOMBRE_EXTRA, type Extra } from "./config";

type Columna = { titulo: string; ancho: number; valor?: (p: Persona) => string };

const VALOR_EXTRA: Record<Extra, (p: Persona) => string> = {
  documento: (p) => `${p.tipoDocumento} ${p.documento}`,
  nacimiento: (p) => p.fechaNacimiento,
  whatsapp: (p) => p.whatsapp,
  pais: (p) => NOMBRE_PAIS[p.pais],
  ciudad: (p) => p.ciudad,
  fase: () => "Fase 2",
};

const columnasDe = (extras: readonly Extra[]): Columna[] => [
  { titulo: "Número de inscripción", ancho: 22, valor: (p) => p.radicado },
  { titulo: "Nombres", ancho: 22, valor: (p) => p.nombres },
  { titulo: "Apellidos", ancho: 22, valor: (p) => p.apellidos },
  { titulo: "Correo", ancho: 30, valor: (p) => p.correo },
  ...extras.map((e) => ({ titulo: NOMBRE_EXTRA[e], ancho: 20, valor: VALOR_EXTRA[e] })),
  { titulo: "Usuario", ancho: 22 },
  { titulo: "Contraseña", ancho: 22 },
  { titulo: "Enlace", ancho: 34 },
];

export function listaCsv(personas: Persona[], extras: readonly Extra[]): string {
  const cols = columnasDe(extras);
  const lineas = [cols.map((c) => celdaCsv(c.titulo, ";")), ...personas.map((p) => cols.map((c) => celdaCsv(c.valor?.(p) ?? "", ";")))];
  return `\uFEFF${lineas.map((l) => l.join(";")).join("\r\n")}\r\n`;
}

export async function listaXlsx(personas: Persona[], extras: readonly Extra[]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Convocatoria Jóvenes creaTIvos";
  const hoja = libro.addWorksheet("Fase 2", { views: [{ state: "frozen", ySplit: 1 }] });
  const cols = columnasDe(extras);
  // Todo como texto: Excel no quita ceros ni convierte una contraseña en fecha o número.
  hoja.columns = cols.map((c, i) => ({ header: c.titulo, key: `c${i}`, width: c.ancho, style: { numFmt: "@" } }));
  hoja.getRow(1).font = { bold: true };
  for (const p of personas) hoja.addRow(cols.map((c) => celdaSegura(c.valor?.(p) ?? "")));
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return Buffer.from(await libro.xlsx.writeBuffer());
}
