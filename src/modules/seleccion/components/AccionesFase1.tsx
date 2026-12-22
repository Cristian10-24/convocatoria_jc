"use client";
// Botones de la fase 1: simular y confirmar.
import { Calculator, ListChecks, LoaderCircle, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import { cuantas, formatoNumero } from "../fase1/config";
import type { Confirmable } from "../fase1/service";
import { enviarJson } from "./peticiones";

const API = "/api/admin/seleccion/fase-1";

export function Simular({ revision, bloqueado, otra, principal }: { revision: number; bloqueado: boolean; otra?: boolean; principal?: boolean }) {
  const router = useRouter();
  const [calculando, setCalculando] = useState(false);
  const [mostrando, empezar] = useTransition();
  const [error, setError] = useState("");
  const ocupado = calculando || mostrando;
  async function simular() {
    setCalculando(true);
    setError("");
    const mensaje = await enviarJson(`${API}/simular`, "POST", { revision });
    setCalculando(false);
    if (mensaje) setError(mensaje);
    else empezar(() => { router.push("/admin/seleccion/fase-1?paso=2"); router.refresh(); });
  }
  return (
    <>
      <button type="button" className={`btn ${principal ? "btn-primario" : "btn-borde"} f1-edita`} disabled={bloqueado || ocupado} title={bloqueado ? "Agrega al menos un criterio activo" : undefined} onClick={() => void simular()}>
        {ocupado ? <LoaderCircle className="giro" /> : <Calculator />}{ocupado ? "Calculando…" : otra ? "Simular otra vez" : "Simular"}
      </button>
      <span className="solo-lector" role="status">{ocupado ? "Revisamos a cada persona inscrita con los criterios. Toma unos segundos." : ""}</span>
      {error ? <p className="aviso-err f1-ancho" role="alert"><TriangleAlert /><span>{error}</span></p> : null}
    </>
  );
}

type Props = { revision: number; resumen: Confirmable; version: number; regla: string; bloqueo: string | null; reintento: boolean };
export function ConfirmarFase1({ revision, resumen: r, version, regla, bloqueo, reintento }: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const boton = reintento ? "Terminar de confirmar" : "Confirmar fase 1";
  async function confirmar() {
    setOcupado(true);
    setError("");
    const mensaje = await enviarJson(`${API}/confirmar`, "POST", { revision });
    setOcupado(false);
    if (mensaje) setError(mensaje);
    else { setAbierto(false); router.refresh(); }
  }
  const dif = r.pasan - r.estimado;
  const filas: [string, string][] = [
    ["Inscritos evaluados", formatoNumero.format(r.total)], ["Pasan a la fase 2", formatoNumero.format(r.pasan)], ["No pasan", formatoNumero.format(r.total - r.pasan)],
    ...(r.estimado ? [["Estimado", `${formatoNumero.format(r.estimado)} (pasan ${dif ? `${formatoNumero.format(Math.abs(dif))} ${dif > 0 ? "más" : "menos"}` : "los mismos"})`] as [string, string]] : []),
    ["Decisiones cambiadas a mano", formatoNumero.format(r.aMano)], ["Criterios", `Versión ${version}`], ["Quiénes pasan", regla],
  ];
  return (
    <>
      <button type="button" className="btn btn-primario f1-edita" disabled={Boolean(bloqueo)} title={bloqueo ?? undefined} aria-describedby={bloqueo ? "f1-bloqueo" : undefined} onClick={() => { setError(""); setAbierto(true); }}><ListChecks />{boton}</button>
      {bloqueo ? <p id="f1-bloqueo" className="solo-lector">{bloqueo}</p> : null}
      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<h2>Confirmar fase 1</h2>} etiquetaCerrar="Cerrar sin confirmar" clase="cajon-lista"
        pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => setAbierto(false)}>Cancelar</button>
          <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void confirmar()}>{ocupado ? <LoaderCircle className="giro" /> : <ListChecks />}{ocupado ? "Confirmando…" : boton}</button></>}>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        <dl className="se-acceso">{filas.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}</dl>
        <div><h3 className="se-h3">Pasan por país</h3>
          <ul className="f1-lista">{r.paises.map((p) => <li key={p.pais}><Bandera pais={p.pais} /><span>{NOMBRE_PAIS[p.pais]}</span><b>{cuantas(p.pasan)}</b></li>)}</ul></div>
        <div className="d-alerta" role="note"><TriangleAlert /><div><b>Después de confirmar no se puede cambiar</b><p className="se-p">Los criterios y las decisiones quedan bloqueados. No se envía ningún correo: eso se hace aparte.</p></div></div>
      </Cajon>
    </>
  );
}
