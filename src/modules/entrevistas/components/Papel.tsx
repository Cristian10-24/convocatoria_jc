// La hoja de papel en pantalla y en la impresora. Siempre blanca, también en modo oscuro. Medidas en milímetros.
import type { CSSProperties } from "react";
import { altoFila, columnasDe, ESCALA_HOJA, letraDato, PAGINA, type Hoja } from "../hoja";
import "./papel.css";

export default function Papel({ hoja: h }: { hoja: Hoja }) {
  const columnas = columnasDe(h.puesto), n = h.filas.length;
  return (
    <section className="en-papel" aria-label={`${h.titulo}. Hoja de ${h.de}`} style={{ "--fila": `${altoFila(n)}mm`, "--cabeza": `${PAGINA.cabeza}mm`, "--titulos": `${PAGINA.titulos}mm`, "--pie": `${PAGINA.pie}mm` } as CSSProperties}>
      <header><div><b>{h.titulo}</b><span>{h.detalle}</span></div><div className="de"><span>Esta hoja es de</span><b>{h.de}</b></div></header>
      <table><colgroup>{columnas.map((c) => <col key={c.titulo} style={{ width: `${c.ancho}mm` }} />)}</colgroup>
        <thead><tr>{columnas.map((c) => <th key={c.titulo} scope="col" className={c.centro ? "c" : undefined}>{c.titulo}</th>)}</tr></thead>
        <tbody>{h.filas.map((f, i) => <tr key={i} className={f.gris ? "gris" : undefined}>{columnas.map((c) => <td key={c.titulo} className={[c.fuerte ? "f" : "", c.total ? "total" : ""].join(" ").trim() || undefined}><div style={c.dato ? { fontSize: `${letraDato(c, String(f[c.dato]), n).toFixed(2)}pt` } : undefined}>{c.dato ? String(f[c.dato]) : ""}</div></td>)}</tr>)}</tbody></table>
      <footer><div>{h.preguntas.map((q, i) => <p key={i}><b>{i + 1}.</b> {q}</p>)}</div><div className="der"><p>{ESCALA_HOJA}</p><p>Al terminar, pasa las notas a tu tabla.</p><p><b>{h.pie}</b></p></div></footer>
    </section>
  );
}
