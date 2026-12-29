// Un PDF sencillo sin librerías: rectángulos y textos con las letras que trae todo lector de PDF (Helvetica). Las medidas van en
// milímetros desde la esquina de arriba a la izquierda; el tamaño de la letra, en puntos.
import "server-only";
import { deflateSync } from "node:zlib";

const PT = 72 / 25.4;
const ANCHOS = [
  "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584",
  "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584",
].map((l) => l.split(" ").map(Number));
/** Signos que en esta codificación tienen otro número. */
const APARTE: Record<string, number> = { "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97 };
function codigos(t: string): number[] {
  return [...t.normalize("NFC")].map((c) => {
    const n = c.codePointAt(0)!;
    if ((n >= 32 && n <= 126) || (n >= 160 && n <= 255)) return n;
    // Una letra que esta codificación no tiene va sin su tilde. Un dibujo, como signo de pregunta.
    const base = c.normalize("NFD").codePointAt(0)!;
    return APARTE[c] ?? (n < 32 ? 32 : base >= 32 && base <= 126 ? base : 63);
  });
}
function ancho1(n: number, negrita: boolean): number {
  const A = ANCHOS[negrita ? 1 : 0]!, base = n > 126 ? String.fromCharCode(n).normalize("NFD").codePointAt(0)! : n;
  if (n === 160) return 278;
  return base === 105 && n !== 105 ? 278 : (A[base - 32] ?? (n === 191 ? 611 : n === 183 ? 278 : 556));
}
export type Letra = { tam: number; negrita?: boolean };
/** Cuánto mide un texto, en milímetros. */
export const anchoTexto = (t: string, l: Letra): number => (codigos(t).reduce((s, n) => s + ancho1(n, Boolean(l.negrita)), 0) / 1000) * l.tam / PT;
/** Recorta con puntos suspensivos lo que no cabe. */
export function recortar(t: string, ancho: number, l: Letra): string {
  if (anchoTexto(t, l) <= ancho) return t;
  const c = [...t.normalize("NFC")];
  while (c.length && anchoTexto(`${c.join("").trimEnd()}…`, l) > ancho) c.pop();
  return c.length ? `${c.join("").trimEnd()}…` : "";
}
const num = (n: number) => String(Math.round(n * 1000) / 1000);
const rgb = (hex: string) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");

export class Pdf {
  private paginas: string[][] = [];
  constructor(private ancho: number, private alto: number, private titulo: string) {}
  get cuantas(): number { return this.paginas.length; }
  pagina(): void { this.paginas.push([]); }
  private poner(s: string) { this.paginas.at(-1)!.push(s); }
  rect(x: number, y: number, w: number, h: number, o: { fondo?: string; borde?: string; grosor?: number }): void {
    this.poner(`q ${o.fondo ? `${rgb(o.fondo)} rg ` : ""}${o.borde ? `${rgb(o.borde)} RG ${num((o.grosor ?? .25) * PT)} w ` : ""}${num(x * PT)} ${num((this.alto - y - h) * PT)} ${num(w * PT)} ${num(h * PT)} re ${o.fondo ? (o.borde ? "B" : "f") : "S"} Q`);
  }
  /** `y` es la línea sobre la que se apoya el texto. */
  texto(t: string, x: number, y: number, o: Letra & { color?: string; alinea?: "izquierda" | "centro" | "derecha" }): void {
    if (!t) return;
    const w = o.alinea && o.alinea !== "izquierda" ? anchoTexto(t, o) : 0, x0 = x - (o.alinea === "centro" ? w / 2 : o.alinea === "derecha" ? w : 0);
    this.poner(`BT /F${o.negrita ? 2 : 1} ${num(o.tam)} Tf ${rgb(o.color ?? "#111111")} rg ${num(x0 * PT)} ${num((this.alto - y) * PT)} Td <${codigos(t).map((n) => n.toString(16).padStart(2, "0")).join("")}> Tj ET`);
  }
  bytes(): Uint8Array {
    const n = this.paginas.length, trozos: Buffer[] = [Buffer.from("%PDF-1.4\n%âãÏÓ\n", "latin1")], lugares: number[] = [];
    let largo = trozos[0]!.length;
    const sumar = (b: Buffer) => { trozos.push(b); largo += b.length; }, objeto = (cuerpo: string, datos?: Buffer) => { lugares.push(largo); sumar(Buffer.from(`${lugares.length} 0 obj\n${cuerpo}\n`, "latin1")); if (datos) { sumar(Buffer.from("stream\n")); sumar(datos); sumar(Buffer.from("\nendstream\n")); } sumar(Buffer.from("endobj\n")); };
    objeto("<< /Type /Catalog /Pages 2 0 R /Lang (es) /ViewerPreferences << /PrintScaling /None >> >>");
    objeto(`<< /Type /Pages /Count ${n} /Kids [${Array.from({ length: n }, (_, i) => `${6 + i * 2} 0 R`).join(" ")}] /MediaBox [0 0 ${num(this.ancho * PT)} ${num(this.alto * PT)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`);
    for (const f of ["Helvetica", "Helvetica-Bold"]) objeto(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`);
    objeto(`<< /Title <${codigos(this.titulo).map((x) => x.toString(16).padStart(2, "0")).join("")}> >>`);
    for (const [i, p] of this.paginas.entries()) { objeto(`<< /Type /Page /Parent 2 0 R /Contents ${7 + i * 2} 0 R >>`); const d = deflateSync(Buffer.from(p.join("\n"), "latin1")); objeto(`<< /Length ${d.length} /Filter /FlateDecode >>`, d); }
    const xref = largo;
    sumar(Buffer.from(`xref\n0 ${lugares.length + 1}\n0000000000 65535 f \n${lugares.map((l) => `${String(l).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${lugares.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`, "latin1"));
    return new Uint8Array(Buffer.concat(trozos));
  }
}
