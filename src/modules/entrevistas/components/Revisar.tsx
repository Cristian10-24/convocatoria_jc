"use client";
// Notas que llegaron y no se aplicaron solas: la casilla ya decía otra cosa, la jornada estaba cerrada o el jurado cambió de puesto.
import { CircleAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { cuantas, NOMBRE_PUESTO, nombrePanel, type Puesto } from "../config";
import { NOMBRE_CAMPO, textoValor, type Campo } from "../notas";
import { useCambio } from "./useCambio";

export type PorRevisar = { id: string; panel: number; persona: string; puesto: Puesto; nombre: string; campo: Campo; actual: string | number; llego: string | number; quien: string; cuando: string; motivo: "distinta" | "ajena" | "cerrada"; /** Sigue en ese panel. */ dentro: boolean };
const MOTIVO = { distinta: "La casilla ya tenía otra nota", ajena: "Llegó cuando ya no estaba en ese puesto o la persona había cambiado", cerrada: "Llegó con las notas cerradas" };
export default function Revisar({ n, codigo, lista, total }: { n: number; codigo: string; lista: PorRevisar[]; total: number }) {
  const [abierta, setAbierta] = useState(false), { ocupado, error, guardar } = useCambio();
  return (
    <section className="caja tb-caja" aria-label="Notas por revisar">
      <div className="d-alerta en-plano" role="note"><TriangleAlert /><div className="en-aviso"><div><b>{cuantas(total, "nota por revisar", "notas por revisar")} en {codigo}</b><p className="en-p">Nada se perdió. Elige con cuál se queda cada casilla.</p></div><button type="button" className="btn btn-borde" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? "Ocultar" : "Revisar"}</button></div></div>
      {error ? <div className="aviso-err" role="alert"><CircleAlert /><span>{error}</span></div> : null}
      {abierta ? <ul className="en-rev">{lista.map((x) => { const decidir = (usar: boolean) => void guardar({ accion: "revisar", n, p: x.panel, persona: x.persona, puesto: x.puesto, id: x.id, usar }, () => {}); return (
        <li key={`${x.persona}${x.puesto}${x.id}`}><div><b>{x.nombre}</b><span>{NOMBRE_PUESTO[x.puesto]}, {NOMBRE_CAMPO[x.campo]}: está <b>{textoValor(x.campo, x.actual)}</b> y llegó <b>{textoValor(x.campo, x.llego)}</b></span><span className="en-suave">{nombrePanel(x.panel)} · {x.quien}, {x.cuando} · {MOTIVO[x.motivo]}</span></div>
          <div className="en-acciones"><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => decidir(false)}>{x.dentro ? "Dejar la que está" : "Descartar"}</button>{x.dentro ? <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => decidir(true)}>Usar la que llegó</button> : null}</div></li>); })}
        {total > lista.length ? <li className="en-suave">Y {total - lista.length} más. Aparecen cuando resuelvas estas.</li> : null}</ul> : null}
    </section>
  );
}
