"use client";
// De dónde sale la decisión de una persona, y el cambio a mano con su motivo. Los datos se piden al abrir.
import { Check, Eye, Hand, LoaderCircle, Lock, Pencil, TriangleAlert, Undo2, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import { formatoNumero, MIN_MOTIVO } from "../fase1/config";
import type { DetallePersona, LineaDetalle } from "../fase1/service";
import { enviarJson, textoError } from "./peticiones";

const API = "/api/admin/seleccion/fase-1";
const n = (x: number) => formatoNumero.format(x);
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));
const Decision = ({ pasa }: { pasa: boolean }) => <span className={pasa ? "chip c-si" : "chip c-mal"}>{pasa ? "Pasa" : "No pasa"}</span>;

function Criterios({ titulo, lineas, suma }: { titulo: string; lineas: LineaDetalle[]; suma?: boolean }) {
  if (!lineas.length) return null;
  return (
    <section><h3 className="se-h3">{titulo}</h3>
      <ul className="f1-criterios">{lineas.map((l, i) => (
        <li key={i}>
          <div><b>{l.nombre}</b><span className="sub-celda">{l.condicion}</span><span>{l.valor}</span></div>
          {suma ? <span className="f1-pts"><b>{n(l.puntos)}</b> de {n(l.de)}</span> : <span className={l.cumple ? "f1-si" : "f1-no"}>{l.cumple ? <Check /> : <X />}{l.cumple ? "Cumple" : "No cumple"}</span>}
        </li>
      ))}</ul>
    </section>
  );
}

export default function DetalleFase1({ id, nombre, puede }: { id: string; nombre: string; puede: boolean }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [d, setD] = useState<DetallePersona | null>(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function abrir() {
    setAbierto(true); setD(null); setError(""); setEditando(false); setMotivo("");
    try {
      const res = await fetch(`${API}/persona/${id}`, { credentials: "same-origin" });
      if (res.ok) setD((await res.json()) as DetallePersona);
      else setError(res.status === 404 ? "Esta persona no está en la simulación actual. Recarga la página." : textoError(res.status));
    } catch { setError(textoError(0)); }
  }
  async function guardar(pasa: boolean | null) {
    if (pasa !== null && motivo.trim().length < MIN_MOTIVO) return setError(`Escribe el motivo, con al menos ${MIN_MOTIVO} letras.`);
    setOcupado(true);
    setError("");
    const mensaje = await enviarJson(`${API}/decision`, "POST", { id, pasa, motivo });
    setOcupado(false);
    if (mensaje) setError(mensaje);
    else { setAbierto(false); router.refresh(); }
  }
  const pie = !d || !puede ? undefined : editando ? (
    <><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => { setEditando(false); setError(""); }}>Cancelar</button>
      <button type="button" className={d.pasa ? "btn btn-peligro f1-edita" : "btn btn-primario f1-edita"} disabled={ocupado} onClick={() => void guardar(!d.pasa)}>{ocupado ? <LoaderCircle className="giro" /> : <Hand />}Cambiar a «{d.pasa ? "No pasa" : "Pasa"}»</button></>
  ) : d.mano ? <button type="button" className="btn btn-borde f1-edita" disabled={ocupado} onClick={() => void guardar(null)}>{ocupado ? <LoaderCircle className="giro" /> : <Undo2 />}Volver a la decisión del sistema</button>
    : <button type="button" className="btn btn-borde f1-edita" onClick={() => setEditando(true)}><Pencil />Cambiar a «{d.pasa ? "No pasa" : "Pasa"}»</button>;

  return (
    <>
      <button type="button" className="btn-ico" aria-haspopup="dialog" aria-label={`Ver el detalle de ${nombre}`} title="Ver detalle" onClick={() => void abrir()}><Eye /></button>
      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<h2>{nombre}</h2>} etiquetaCerrar="Cerrar" clase="cajon-lista" cerrarFuera={!editando} pie={pie}>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        {!d ? (error ? null : <p className="se-suave" role="status">Cargando…</p>) : (
          <>
            <div><Link className="btn btn-borde" href={`/admin/inscritos/${id}?de=f1`}><UserRound />Abrir la ficha completa</Link></div>
            <div className="se-persona"><span className="sub-celda">{d.radicado}</span><span>{d.ciudad}, {NOMBRE_PAIS[d.pais]}{d.menor ? ". Menor de edad" : ""}</span></div>
            <div className="f1-decision"><Decision pasa={d.pasa} /><span>{d.mano ? "Decisión cambiada a mano" : d.sistema ? (d.minimo ? `Cumple todo y llega a ${n(d.minimo)} puntos` : "Cumple todo") : d.motivo}.</span></div>
            {d.mano ? <div className="aviso-info"><Hand /><span><b>Motivo:</b> {d.mano.motivo}<span className="sub-celda">Por {d.mano.por}, el {cuando(d.mano.en)}</span><span className="sub-celda">El sistema había dicho «{d.sistema ? "Pasa" : "No pasa"}». {d.motivo}.</span></span></div> : null}
            {editando ? (
              <label className="campo"><span className="lbl">Motivo del cambio</span>
                <textarea className="input f1-texto" rows={3} maxLength={500} value={motivo} autoFocus onChange={(e) => { setMotivo(e.target.value); setError(""); }} />
                <span className="ayuda">Queda en el historial con tu nombre y la fecha.</span></label>
            ) : null}
            <Criterios titulo="Debe cumplir" lineas={d.debe} />
            <Criterios titulo="De dónde sale cada punto" lineas={d.suma} suma />
            {d.suma.length ? <div className="se-fila"><b>Total</b><span><b>{n(d.puntos)}</b> de {n(d.maximo)}{d.minimo ? `. Mínimo para pasar: ${n(d.minimo)}` : ""}</span></div> : null}
            <section><h3 className="se-h3">Género y poblaciones</h3><p className="ayuda">No cuentan en esta fase. Sus puntos adicionales se suman en la selección final.</p>
              {d.sensibles ? <dl className="se-acceso">{d.sensibles.map((s) => <div key={s.nombre}><dt>{s.nombre}</dt><dd>{s.valor}</dd></div>)}</dl> : <p className="f1-reservado"><Lock />Dato reservado</p>}</section>
            <p className="ayuda">Calculado el {cuando(d.en)} con la versión {d.version} de los criterios.</p>
          </>
        )}
      </Cajon>
    </>
  );
}
