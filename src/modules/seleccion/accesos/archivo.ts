// Lee el archivo que se sube: Excel (.xlsx) o CSV. Devuelve texto por celda y marca lo que Excel cambió por su cuenta
// (fechas, números largos, fórmulas con error): una contraseña alterada no debe entrar en silencio.
import "server-only";
import ExcelJS from "exceljs";
import { MAX_ARCHIVO, MAX_COLUMNAS, MAX_FILAS, type Dato, type ErrorArchivo } from "./config";

export type Celda = { texto: string; alterada?: string };
export type Tabla = { columnas: string[]; filas: { numero: number; celdas: Celda[] }[] };
type Cruda = { numero: number; celdas: Celda[] };

const VACIA: Celda = { texto: "" };

function celdaExcel(v: ExcelJS.CellValue): Celda {
  if (v === null || v === undefined) return VACIA;
  if (typeof v === "string") return { texto: v.trim() };
  if (typeof v === "number") return Number.isSafeInteger(v) || Math.abs(v) < 1e15 ? { texto: String(v) } : { texto: String(v), alterada: "Excel cambió un número largo: escríbelo como texto" };
  if (typeof v === "boolean") return { texto: v ? "VERDADERO" : "FALSO" };
  if (v instanceof Date) return { texto: "(fecha)", alterada: "Excel lo convirtió en una fecha: escríbelo como texto" };
  if ("richText" in v) return { texto: v.richText.map((t) => t.text).join("").trim() };
  if ("hyperlink" in v) return celdaExcel(v.text as ExcelJS.CellValue);
  if ("error" in v) return { texto: "", alterada: "La celda tiene un error de Excel" };
  if ("formula" in v || "sharedFormula" in v) return v.result === undefined ? { texto: "", alterada: "La fórmula no trae resultado" } : celdaExcel(v.result as ExcelJS.CellValue);
  return { texto: "", alterada: "No se pudo leer la celda" };
}

async function leerExcel(datos: Buffer): Promise<Cruda[] | ErrorArchivo> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(datos as unknown as ArrayBuffer);
  const hoja = libro.worksheets.find((h) => h.state === "visible" && h.actualRowCount > 0);
  if (!hoja) return "vacio";
  if (hoja.actualRowCount > MAX_FILAS + 1 || hoja.actualColumnCount > MAX_COLUMNAS) return "muchas_filas";
  const filas: Cruda[] = [];
  hoja.eachRow((fila, numero) => {
    const celdas: Celda[] = [];
    fila.eachCell((c, i) => { if (i <= MAX_COLUMNAS) celdas[i - 1] = celdaExcel(c.value); });
    filas.push({ numero, celdas: Array.from(celdas, (c) => c ?? VACIA) });
  });
  return filas;
}

/** Excel en español guarda el CSV con «;» y a veces en Windows-1252. */
function leerCsv(datos: Buffer): Cruda[] | ErrorArchivo {
  if (datos.includes(0)) return "formato";
  let texto: string;
  try { texto = new TextDecoder("utf-8", { fatal: true }).decode(datos); } catch { texto = new TextDecoder("windows-1252").decode(datos); }
  const primera = texto.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const sep = [";", "\t", ","].sort((a, b) => primera.split(b).length - primera.split(a).length)[0]!;
  const filas: Cruda[] = [];
  let celdas: Celda[] = [], actual = "", citada = false, numero = 1;
  const cerrarCelda = () => {
    const t = actual.trim();
    celdas.push(/^\d([.,]\d+)?E\+\d+$/i.test(t) ? { texto: t, alterada: "Excel cambió un número largo: escríbelo como texto" } : { texto: t });
    actual = "";
  };
  const cerrarFila = () => { cerrarCelda(); filas.push({ numero, celdas }); celdas = []; numero++; };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (citada) {
      if (c !== '"') actual += c;
      else if (texto[i + 1] === '"') { actual += '"'; i++; }
      else citada = false;
    } else if (c === '"' && !actual.trim()) { citada = true; actual = ""; }
    else if (c === sep) cerrarCelda();
    else if (c === "\n") cerrarFila();
    else if (c !== "\r") actual += c;
    if (filas.length > MAX_FILAS + 50 || celdas.length > MAX_COLUMNAS) return "muchas_filas";
  }
  if (citada) return "formato";
  if (actual || celdas.length) cerrarFila();
  return filas;
}

export async function leerTabla(datos: Buffer): Promise<{ ok: true; tabla: Tabla } | { ok: false; error: ErrorArchivo }> {
  if (datos.length > MAX_ARCHIVO) return { ok: false, error: "muy_grande" };
  let crudas: Cruda[] | ErrorArchivo;
  try {
    crudas = datos.subarray(0, 2).toString("latin1") === "PK" ? await leerExcel(datos) : leerCsv(datos);
  } catch {
    return { ok: false, error: "formato" };
  }
  if (typeof crudas === "string") return { ok: false, error: crudas };
  const [cabeza, ...filas] = crudas.filter((f) => f.celdas.some((c) => c.texto || c.alterada));
  if (!cabeza || !filas.length) return { ok: false, error: "vacio" };
  if (filas.length > MAX_FILAS) return { ok: false, error: "muchas_filas" };
  const ancho = Math.max(cabeza.celdas.length, ...filas.slice(0, 50).map((f) => f.celdas.length));
  const nombres = Array.from({ length: ancho }, (_, i) => cabeza.celdas[i]?.texto.slice(0, 60) ?? "");
  const columnas = nombres.map((n, i) => (!n ? `Columna ${i + 1}` : nombres.indexOf(n) === i ? n : `${n} (columna ${i + 1})`));
  return { ok: true, tabla: { columnas, filas } };
}

const PISTAS: Record<Dato, RegExp> = {
  numero: /numero de inscripcion|n[o°º.]* ?(de )?inscripcion|radicado|^inscripcion$/,
  usuario: /usuario|^user|login/,
  clave: /contrasena|^clave|password/,
  enlace: /enlace|^link|url/,
};
/** Columna de cada dato según su título. -1: no se reconoció. */
export function relacionSugerida(columnas: string[]): Record<Dato, number> {
  const limpias = columnas.map((c) => c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
  const buscar = (d: Dato) => limpias.findIndex((c) => PISTAS[d].test(c));
  return { numero: buscar("numero"), usuario: buscar("usuario"), clave: buscar("clave"), enlace: buscar("enlace") };
}
