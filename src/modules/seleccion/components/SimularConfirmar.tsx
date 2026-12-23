"use client";
// Botones que comparten las fases 1 y 2: simular, y confirmar con su resumen.
import { Calculator, ListChecks, LoaderCircle, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import { cuantas } from "../fase1/config";
import { enviarJson } from "./peticiones";

type PropsSimular = { fase: 1 | 2; destino: string; revision: number; /** Por qué no se puede simular. */ bloqueo: string | null; otra?: boolean; principal?: boolean };
export function BotonSimular({ fase, destino, revision, bloqueo, otra, principal }: PropsSimular) {
  const router = useRouter();
  const [calculando, setCalculando] = useState(false);
  const [mostrando, empezar] = useTransition();
  const [error, setError] = useState("");
  const ocupado = calculando || mostrando;
  async function simular() {
    setCalculando(true);
    setError("");
    const mensaje = await enviarJson(`/api/admin/seleccion/fase-${fase}/simular`, "POST", { revision });
    setCalculando(false);
    if (mensaje) setError(mensaje);
    else empezar(() => { router.push(destino); router.refresh(); });
  }
  return (
    <>
      <button type="button" className={`btn ${principal ? "btn-primario" : "btn-borde"} f1-edita`} disabled={Boolean(bloqueo) || ocupado} title={bloqueo ?? undefined} onClick={() => void simular()}>
        {ocupado ? <LoaderCircle className="giro" /> : <Calculator />}{ocupado ? "Calculando…" : otra ? "Simular otra vez" : "Simular"}
      </button>
      <span className="solo-lector" role="status">{ocupado ? "Revisamos a cada persona. Toma unos segundos." : ""}</span>
      {error ? <p className="aviso-err f1-ancho" role="alert"><TriangleAlert /><span>{error}</span></p> : null}
    </>
  );
}

type PropsConfirmar = { fase: 1 | 2; revision: number; filas: [string, string][]; paises: { pais: PaisSlug; pasan: number }[]; bloqueados: string; bloqueo: string | null; reintento: boolean };
export function BotonConfirmar({ fase, revision, filas, paises, bloqueados, bloqueo, reintento }: PropsConfirmar) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const boton = reintento ? "Terminar de confirmar" : `Confirmar fase ${fase}`;
  async function confirmar() {
    setOcupado(true);
    setError("");
    const mensaje = await enviarJson(`/api/admin/seleccion/fase-${fase}/confirmar`, "POST", { revision });
    setOcupado(false);
    if (mensaje) setError(mensaje);
    else { setAbierto(false); router.refresh(); }
  }
  return (
    <>
      <button type="button" className="btn btn-primario f1-edita" disabled={Boolean(bloqueo)} title={bloqueo ?? undefined} aria-describedby={bloqueo ? "f1-bloqueo" : undefined} onClick={() => { setError(""); setAbierto(true); }}><ListChecks />{boton}</button>
      {bloqueo ? <p id="f1-bloqueo" className="solo-lector">{bloqueo}</p> : null}
      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<h2>Confirmar fase {fase}</h2>} etiquetaCerrar="Cerrar sin confirmar" clase="cajon-lista"
        pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => setAbierto(false)}>Cancelar</button>
          <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void confirmar()}>{ocupado ? <LoaderCircle className="giro" /> : <ListChecks />}{ocupado ? "Confirmando…" : boton}</button></>}>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        <dl className="se-acceso">{filas.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}</dl>
        <div><h3 className="se-h3">Pasan por país</h3>
          <ul className="f1-lista">{paises.map((p) => <li key={p.pais}><Bandera pais={p.pais} /><span>{NOMBRE_PAIS[p.pais]}</span><b>{cuantas(p.pasan)}</b></li>)}</ul></div>
        <div className="d-alerta" role="note"><TriangleAlert /><div><b>Después de confirmar no se puede cambiar</b><p className="se-p">{bloqueados} No se envía ningún correo: eso se hace aparte.</p></div></div>
      </Cajon>
    </>
  );
}
