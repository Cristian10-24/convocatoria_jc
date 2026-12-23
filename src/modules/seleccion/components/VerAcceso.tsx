"use client";
// Acceso de una persona. Las credenciales se piden al servidor solo al tocar «Mostrar»: quedan fuera de la página, y cada
// consulta queda registrada. Al cerrar el panel se olvidan. También se le envía el correo otra vez, corrigiendo la dirección.
import { CircleCheck, Eye, EyeOff, KeyRound, LoaderCircle, Mail, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { correoValido, normalizarCorreo } from "@/shared/validation/correo";
import Cajon from "@/shared/ui/panel/Cajon";
import { ESTADO_CORREO, IMPEDIMENTO, type EstadoCorreo, type Impedimento } from "../fase2/config";
import { enviarJson, textoError } from "./peticiones";

type Acceso = { usuario: string; clave: string; enlace: string };
type Props = { id: string; nombre: string; radicado: string; correo: string; envio: { estado: EstadoCorreo; en?: number; por?: string } | null; impedimento: Impedimento | null };

export default function VerAcceso({ id, nombre, radicado, correo, envio, impedimento }: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [acceso, setAcceso] = useState<Acceso | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [direccion, setDireccion] = useState(correo);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState("");
  const abrir = () => { setDireccion(correo); setEnviado(""); setError(""); setAbierto(true); };
  const cerrar = () => { setAbierto(false); setAcceso(null); if (enviado) router.refresh(); };

  async function mostrar() {
    setCargando(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/seleccion/accesos/${id}`, { method: "POST", credentials: "same-origin" });
      if (res.ok) setAcceso((await res.json()) as Acceso);
      else setError(res.status === 404 ? "Esta persona ya no tiene acceso. Recarga la página." : textoError(res.status));
    } catch { setError(textoError(0)); }
    setCargando(false);
  }
  const nueva = normalizarCorreo(direccion), cambia = nueva !== normalizarCorreo(correo);
  async function enviar() {
    if (cambia && !correoValido(nueva)) return setError("Escribe un correo válido.");
    setEnviando(true);
    setError("");
    setEnviado("");
    const mensaje = await enviarJson(`/api/admin/seleccion/accesos/${id}/correo`, "POST", cambia ? { correo: nueva } : {});
    setEnviando(false);
    if (mensaje) setError(mensaje);
    else setEnviado(`Enviamos el correo a ${nueva}.`);
  }
  const OCULTO = "••••••••";
  return (
    <>
      <button type="button" className="btn-ico" aria-haspopup="dialog" aria-label={`Ver el acceso de ${nombre}`} title="Ver acceso" onClick={abrir}><KeyRound /></button>
      <Cajon abierto={abierto} alCerrar={cerrar} titulo={<h2>Acceso a la prueba</h2>} etiquetaCerrar="Cerrar" cerrarFuera={!cambia}>
        <div className="se-persona"><b>{nombre}</b><span className="sub-celda">{radicado}</span></div>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        <dl className="se-acceso" aria-live="polite">
          <div><dt>Usuario</dt><dd>{acceso?.usuario ?? OCULTO}</dd></div>
          <div><dt>Contraseña</dt><dd>{acceso?.clave ?? OCULTO}</dd></div>
          <div><dt>Enlace</dt><dd>{acceso?.enlace ?? OCULTO}</dd></div>
        </dl>
        <div>{acceso ? <button type="button" className="btn btn-borde" onClick={() => setAcceso(null)}><EyeOff />Ocultar</button>
          : <button type="button" className="btn btn-borde" disabled={cargando} onClick={() => void mostrar()}>{cargando ? <LoaderCircle className="giro" /> : <Eye />}Mostrar</button>}
          <p className="ayuda">Cada vez que alguien muestra un acceso queda registrado quién fue y cuándo.</p></div>
        <section aria-label="Correo con el acceso" className="f2-envio">
          <h3 className="se-h3">Correo con el acceso</h3>
          {envio ? <p className="f1-decision"><span className={ESTADO_CORREO[envio.estado].clase}>{ESTADO_CORREO[envio.estado].nombre}</span>{envio.en ? <span>{fechaHora(aLocal(envio.en, "col"))}{envio.por === "postulante" ? ". Lo pidió la persona." : envio.por ? `, por ${envio.por}` : ""}</span> : null}</p> : null}
          <label className="campo"><span className="lbl">Dirección</span>
            <input className="input input-sm" type="email" autoComplete="off" maxLength={200} value={direccion} onChange={(e) => { setDireccion(e.target.value); setError(""); setEnviado(""); }} />
            {cambia ? <span className="ayuda">Vamos a cambiar el correo de su inscripción. Los enlaces que ya le enviamos dejan de servir.</span> : null}</label>
          {impedimento ? <p className="ayuda">{IMPEDIMENTO[impedimento]}</p> : null}
          {enviado ? <div className="aviso-panel ok" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{enviado}</span></div></div> : null}
          <button type="button" className="btn btn-primario" disabled={enviando || Boolean(impedimento) || Boolean(enviado)} onClick={() => void enviar()}>{enviando ? <LoaderCircle className="giro" /> : <Mail />}{enviando ? "Enviando…" : cambia ? "Corregir y enviar" : envio?.estado === "enviado" ? "Enviar otra vez" : "Enviar correo"}</button>
        </section>
      </Cajon>
    </>
  );
}
