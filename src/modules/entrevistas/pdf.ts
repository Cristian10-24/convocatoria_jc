// Las mismas hojas de papel, en PDF: una página por puesto.
import "server-only";
import { anchoTexto, Pdf, recortar } from "@/shared/pdf/pdf";
import { altoFila, columnasDe, ESCALA_HOJA, letraDato, PAGINA, UTIL, type Hoja } from "./hoja";

export function pdfDeHojas(hojas: readonly Hoja[], titulo: string): Uint8Array {
  const doc = new Pdf(PAGINA.ancho, PAGINA.alto, titulo), M = PAGINA.margen, R = "#5b5b5b";
  for (const h of hojas) {
    doc.pagina();
    const de = { tam: 11.5, negrita: true }, caja = Math.min(110, Math.max(72, anchoTexto(h.de, de) + 7)), izquierda = UTIL - caja - 6;
    doc.texto(recortar(h.titulo, izquierda, { tam: 14, negrita: true }), M, M + 5.4, { tam: 14, negrita: true });
    doc.texto(recortar(h.detalle, izquierda, { tam: 9.5 }), M, M + 10.2, { tam: 9.5 });
    doc.rect(M + UTIL - caja, M + .3, caja, 11.6, { borde: "#111111", grosor: .5 });
    doc.texto("Esta hoja es de", M + UTIL - caja + 3.5, M + 4.4, { tam: 8 });
    doc.texto(recortar(h.de, caja - 7, de), M + UTIL - caja + 3.5, M + 9.4, de);
    const columnas = columnasDe(h.puesto), fila = altoFila(h.filas.length);
    let x = M, y = M + PAGINA.cabeza;
    for (const c of columnas) {
      doc.rect(x, y, c.ancho, PAGINA.titulos, { fondo: "#0c175d", borde: R });
      doc.texto(c.titulo, c.centro ? x + c.ancho / 2 : x + 1, y + PAGINA.titulos / 2 + .95, { tam: 7.5, negrita: true, color: "#ffffff", alinea: c.centro ? "centro" : "izquierda" });
      x += c.ancho;
    }
    y += PAGINA.titulos;
    for (const f of h.filas) {
      x = M;
      for (const c of columnas) {
        const l = { tam: letraDato(c, c.dato ? String(f[c.dato]) : "", h.filas.length), negrita: c.fuerte };
        doc.rect(x, y, c.ancho, fila, { fondo: c.total ? (f.gris ? "#f6b8b8" : "#fbd3d3") : f.gris ? "#dcdcdc" : "#ffffff", borde: R });
        if (c.dato) doc.texto(recortar(String(f[c.dato]), c.ancho - 2, l), x + 1, y + fila / 2 + l.tam * .125, l);
        x += c.ancho;
      }
      y += fila;
    }
    y += 5;
    const derecha = Math.max(...[ESCALA_HOJA, "Al terminar, pasa las notas a tu tabla."].map((t) => anchoTexto(t, { tam: 8 })), anchoTexto(h.pie, { tam: 8, negrita: true }));
    h.preguntas.forEach((q, i) => { doc.texto(`${i + 1}.`, M, y + i * 4, { tam: 8, negrita: true }); doc.texto(recortar(q, UTIL - derecha - 10, { tam: 8 }), M + 4, y + i * 4, { tam: 8 }); });
    doc.texto(ESCALA_HOJA, M + UTIL, y, { tam: 8, alinea: "derecha" });
    doc.texto("Al terminar, pasa las notas a tu tabla.", M + UTIL, y + 4, { tam: 8, alinea: "derecha" });
    doc.texto(h.pie, M + UTIL, y + 8, { tam: 8, negrita: true, alinea: "derecha" });
  }
  return doc.bytes();
}
