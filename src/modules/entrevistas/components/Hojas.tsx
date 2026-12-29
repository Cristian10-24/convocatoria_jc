"use client";
// Vista de las hojas para calificar en papel: imprimir desde el navegador o bajar el mismo contenido en PDF.
import { ArrowLeft, Download, Printer, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cuantas, NOMBRE_PUESTO, nombrePanel, PUESTOS, type Puesto } from "../config";
import type { Hoja, QueImprimir } from "../hoja";
import "./entrevistas.css";
import Papel from "./Papel";

type Props = {
  hojas: Hoja[]; volver: string; pdf: string; /** Versión que se imprimió antes y qué cambió. */ aviso?: { vieja: number; textos: string[] } | null;
  /** Solo el equipo que organiza elige qué imprimir. */ elegir?: { ruta: string; q: QueImprimir; paneles: number; total: number };
  /** Deja constancia de la versión impresa, para avisar si el panel cambia después. */ anotar(): Promise<unknown>;
};
export default function Hojas({ hojas, volver, pdf, aviso, elegir, anotar }: Props) {
  const router = useRouter(), n = hojas.length, [aviso2, setAviso2] = useState("");
  const ir = (x: Partial<QueImprimir>) => { const q = { ...elegir!.q, ...x }; router.replace(`${elegir!.ruta}?${new URLSearchParams({ que: q.que, ...(q.que === "jor" ? {} : { panel: String(q.panel) }), ...(q.que === "uno" ? { puesto: q.puesto } : {}) })}`, { scroll: false }); };
  // Sin conexión también se puede imprimir: solo falta la constancia, y se dice.
  const constancia = () => void anotar().catch(() => setAviso2("Se imprimió, pero no pudimos guardar que ya la tienes. Si el panel cambia, no te avisaremos."));
  const campo = (nombre: string, valor: string, poner: (v: string) => void, opciones: ReactNode) => <label className="campo"><span className="lbl">{nombre}</span><select className="input input-sm" value={valor} onChange={(e) => poner(e.target.value)}>{opciones}</select></label>;
  return <>
    <div className="t-cab en-cab"><div className="en-volver"><Link className="btn-ico" href={volver} aria-label="Volver" title="Volver"><ArrowLeft /></Link><div><h1>Hojas para calificar</h1><p>{n === 1 ? "Una hoja carta, horizontal." : `${cuantas(n, "hoja", "hojas")} carta, horizontales. Cada puesto recibe la suya, con su nombre.`}</p></div></div>
      <div className="en-acciones"><a className="btn btn-borde" href={pdf} onClick={constancia}><Download />Descargar PDF</a><button type="button" className="btn btn-primario" disabled={!n} onClick={() => { constancia(); window.print(); }}><Printer />{n === 1 ? "Imprimir" : `Imprimir ${n} hojas`}</button></div></div>
    {aviso ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>El panel cambió después de imprimir</b><p className="en-p">{aviso.textos.join(" ")} Esta es la versión {hojas[0]?.v}. Bota las hojas de la versión {aviso.vieja}.</p></div></div> : null}
    {aviso2 ? <div className="d-alerta" role="status"><TriangleAlert /><span>{aviso2}</span></div> : null}
    {elegir ? <section className="caja en-elige"><div className="en-dos">
      {campo("Qué imprimir", elegir.q.que, (que) => ir({ que: que as QueImprimir["que"] }), <><option value="jor">Toda la jornada: {cuantas(elegir.total, "hoja", "hojas")}</option><option value="pan">Un panel: 4 hojas, una por puesto</option><option value="uno">Una sola hoja</option></>)}
      {elegir.q.que !== "jor" ? campo("Panel", String(elegir.q.panel), (v) => ir({ panel: Number(v) }), Array.from({ length: elegir.paneles }, (_, i) => <option key={i} value={i}>{nombrePanel(i)}</option>)) : null}
      {elegir.q.que === "uno" ? campo("Hoja de", elegir.q.puesto, (v) => ir({ puesto: v as Puesto }), PUESTOS.map((k) => <option key={k} value={k}>{NOMBRE_PUESTO[k]}</option>)) : null}</div></section> : null}
    {n ? <div className="caja en-papeles" tabIndex={0} role="region" aria-label="Vista de las hojas">{hojas.map((h) => <Papel key={`${h.panel}${h.puesto}`} hoja={h} />)}</div> : <section className="caja"><div className="estado"><h2 className="h-caja">No hay personas en estos paneles</h2></div></section>}
  </>;
}
