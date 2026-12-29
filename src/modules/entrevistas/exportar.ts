// El Excel de un panel con las hojas de siempre: General, una por puesto, Imprimir y la guía de preguntas. Los totales van con
// fórmulas, así el archivo sirve también como plan de emergencia: se puede seguir calificando en él.
import "server-only";
import ExcelJS from "exceljs";
import { celdaSegura } from "@/shared/security/exportacion";
import { citaHora, tramos, turnoDe } from "./agenda";
import { DISPONIBILIDADES, enumerar, ESCALA, horaLegible, NOMBRE_PUESTO, nombrePanel, PRINCIPALES, PUESTOS, TOTAL_MAXIMO, type Jornada, type Puesto } from "./config";
import { presenciaDe, VACIOS } from "./notas";
import { nombreJurado, type Contexto } from "./service";

const AZUL = "FF0C175D", GRIS = "FFDCDCDC", ROSADO = "FFFBD3D3";
const s = (v: string): string => String(celdaSegura(v)), nota = (n: number) => n || null, letra = (n: number) => String.fromCharCode(64 + n);
type Celda = string | number | null | ExcelJS.CellHyperlinkValue | ExcelJS.CellFormulaValue;
type Columna = [titulo: string, ancho: number];

export async function excelDePanel(c: Contexto, j: Jornada, p: number): Promise<Buffer> {
  const panel = j.paneles[p]!, T = tramos(c.w.config, j.hora), titulo = `TABLA DE PUNTUACIÓN ${j.codigo} - ${nombrePanel(p).toUpperCase()}`, equipo = (k: Puesto) => enumerar(panel.equipo[k].map((u) => nombreJurado(c, u))) || "Sin asignar";
  const gente = panel.turnos.flatMap((ids, i) => ids.flatMap((id) => { const x = c.personas?.get(id); return x ? [{ x, s: i + 1, grupo: turnoDe(j, p, i + 1), cita: horaLegible(citaHora(c.w.config, T[i]!.hora)), n: c.notas.get(`${j.n}|${p}|${id}`) ?? {} }] : []; }));
  const libro = new ExcelJS.Workbook(), PRIMERA = 4, ultima = PRIMERA + Math.max(1, gente.length) - 1;
  libro.creator = "Convocatoria Jóvenes creaTIvos"; libro.created = new Date(c.w.ahora); libro.calcProperties = { fullCalcOnLoad: true };
  function hoja(nombre: string, sub: string, columnas: Columna[], fila: (g: (typeof gente)[number], r: number) => Celda[], rosadas: string[] = ["Total"], imprimir = false) {
    const h = libro.addWorksheet(nombre, { views: [{ state: "frozen", ySplit: 3 }], pageSetup: { paperSize: 1 as ExcelJS.PaperSize, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1, margins: { left: .3, right: .3, top: .3, bottom: .3, header: 0, footer: 0 } } });
    h.columns = columnas.map(([, width]) => ({ width }));
    h.addRow([s(titulo)]).font = { bold: true, size: 14 }; h.addRow([s(sub)]);
    h.addRow(columnas.map(([t]) => t)).eachCell((x) => { x.font = { bold: true, color: { argb: "FFFFFFFF" } }; x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } }; });
    let par = 0, antes = 0;
    gente.forEach((g, i) => {
      if (g.s !== antes) { antes = g.s; par++; }
      const f = h.addRow(fila(g, PRIMERA + i));
      columnas.forEach(([t], q) => { const x = f.getCell(q + 1); if (/^(PREGUNTA|P\d|Total|Puntaje|CAPITÁN|JURADO|PRESENTE)/.test(t)) x.alignment = { horizontal: "center" }; const rosa = rosadas.includes(t); x.border = { top: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" }, bottom: { style: "thin" } }; if (rosa || par % 2) x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rosa ? ROSADO : GRIS } }; });
    });
    if (imprimir) { h.addRow([]); for (const [i, q] of c.w.config.preguntas.entries()) h.addRow([s(`${i + 1}. ${q.texto}`)]); }
    return h;
  }
  /** Total de esa persona en la hoja de un puesto. Las filas van en el mismo orden en todas. */
  const COL_TOTAL = letra(12), suma = (k: Puesto, r: number, valor: number): ExcelJS.CellFormulaValue => ({ formula: `'${NOMBRE_PUESTO[k]}'!${COL_TOTAL}${r}`, result: valor, date1904: false });
  const tot = (g: (typeof gente)[number], k: Puesto) => { const v = g.n[k] ?? VACIOS; return v.p1 + v.p2 + v.p3; };
  hoja("General", `${enumerar(PUESTOS.map((k) => `${NOMBRE_PUESTO[k]}: ${equipo(k)}`))}`, [["ID", 16], ["EMAIL", 30], ["NOMBRES", 20], ["APELLIDOS", 22], ["IE", 30], ["GRADO", 12], ["CELULAR", 16], ["GRUPO", 10], ["HORA", 12], ["ENLACE", 34], ["CAPITÁN", 10], ["JURADO 1", 10], ["JURADO 2", 10], ["Total", 8], ["Puntaje", 9], ["DISPONIBILIDAD", 24], ["PRESENTE", 10]], (g, r) => {
    const t = PRINCIPALES.reduce((n, k) => n + tot(g, k), 0), pre = presenciaDe(g.n);
    return [s(g.x.radicado), s(g.x.correo), s(g.x.nombres), s(g.x.apellidos), s(g.x.colegio), s(g.x.grado), s(g.x.celular), g.grupo, g.cita, panel.enlace ? { text: panel.enlace, hyperlink: panel.enlace } : "", ...PRINCIPALES.map((k) => suma(k, r, tot(g, k))), { formula: `SUM(K${r}:M${r})`, result: t, date1904: false }, { formula: `N${r}/${TOTAL_MAXIMO}*100`, result: (t / TOTAL_MAXIMO) * 100, date1904: false }, s(g.n.cap?.dis ?? ""), pre === "si" ? "Sí" : pre === "no" ? "No" : ""];
  }, ["Total", "Puntaje"]).getColumn(15).numFmt = "0.0";
  for (const k of PUESTOS) {
    // El correo y el celular van solo en la hoja del Soporte, igual que en el panel.
    const sop = k === "sop", columnas: Columna[] = [["EMAIL", sop ? 30 : 4], ["NOMBRES", 20], ["APELLIDOS", 22], ["IE", 30], ["GRADO", 12], ["CELULAR", sop ? 16 : 4], ["GRUPO", 10], ["HORA", 12], ["PREGUNTA 1", 11], ["PREGUNTA 2", 11], ["PREGUNTA 3", 11], ["Total", 8], ...((k === "cap" ? [["DISPONIBILIDAD", 24]] : sop ? [["PAÍS", 12], ["PRESENTE", 10]] : []) as Columna[]), ["COMENTARIOS", 40]];
    const h = hoja(NOMBRE_PUESTO[k], `${NOMBRE_PUESTO[k]}: ${equipo(k)}`, columnas, (g, r) => {
      const v = g.n[k] ?? VACIOS, pre = presenciaDe(g.n);
      return [sop ? s(g.x.correo) : "", s(g.x.nombres), s(g.x.apellidos), s(g.x.colegio), s(g.x.grado), sop ? s(g.x.celular) : "", g.grupo, g.cita, nota(v.p1), nota(v.p2), nota(v.p3), { formula: `SUM(I${r}:K${r})`, result: v.p1 + v.p2 + v.p3, date1904: false }, ...(k === "cap" ? [s(v.dis)] : sop ? [g.x.pais.toUpperCase(), pre === "si" ? "Sí" : pre === "no" ? "No" : ""] : []), s(v.com)];
    });
    if (!sop) { h.getColumn(1).hidden = true; h.getColumn(6).hidden = true; }
    for (let r = PRIMERA; r <= ultima; r++) {
      for (const q of [9, 10, 11]) h.getCell(r, q).dataValidation = { type: "whole", operator: "between", formulae: [1, 5], allowBlank: true, showErrorMessage: true, error: "Escribe una nota de 1 a 5." };
      if (k === "cap") h.getCell(r, 13).dataValidation = { type: "list", allowBlank: true, formulae: [`"${DISPONIBILIDADES.join(",")}"`] };
      if (sop) h.getCell(r, 14).dataValidation = { type: "list", allowBlank: true, formulae: ['"Sí,No"'] };
    }
  }
  hoja("Imprimir", "Hoja de: ______________________________", [["NOMBRES", 20], ["APELLIDOS", 22], ["GRADO", 12], ["GRUPO", 10], ["HORA", 12], ["P1", 6], ["P2", 6], ["P3", 6], ["Total", 8], ["COMENTARIOS", 46]], (g) => [s(g.x.nombres), s(g.x.apellidos), s(g.x.grado), g.grupo, g.cita, null, null, null, null, null], ["Total"], true);
  const guia = libro.addWorksheet("Guía de Preguntas", { pageSetup: { paperSize: 1 as ExcelJS.PaperSize, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1 } }); guia.columns = [{ width: 6 }, { width: 90 }, { width: 40 }];
  guia.addRow(["", "Pregunta", "Mide"]).font = { bold: true };
  c.w.config.preguntas.forEach((q, i) => guia.addRow([i + 1, s(q.texto), s(q.mide)]));
  guia.addRow([]); guia.addRow(["", "Escala"]).font = { bold: true };
  for (let n = 5; n; n--) guia.addRow([n, ESCALA[n]]);
  return Buffer.from(await libro.xlsx.writeBuffer());
}
