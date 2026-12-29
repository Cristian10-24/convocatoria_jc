"use client";
// Activar el segundo paso: contraseña, código QR con el primer código, y los códigos de recuperación.
import { useState, type FormEvent } from "react";
import Icono from "@/shared/ui/Icono";
import { RUTA_CUENTA, RUTA_INICIO } from "../config/acceso";
import { TEXTOS_SEGUNDO as T, textoErrorSegundo } from "../config/textosSegundo";
import BotonSalir from "./BotonSalir";
import CampoClave from "./CampoClave";
import CampoCodigo from "./CampoCodigo";
import CodigosRecuperacion from "./CodigosRecuperacion";
import PantallaAcceso from "./PantallaAcceso";
import { pedirSegundo } from "./pedirSegundo";
import "./segundo.css";

const RUTA = "/api/auth/segundo";

export default function ActivarSegundo({ obligatorio }: { obligatorio: boolean }) {
  const [clave, setClave] = useState("");
  const [codigo, setCodigo] = useState("");
  const [app, setApp] = useState<{ clave: string; qr: { lado: number; trazo: string } } | null>(null);
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError("");
    const r = await pedirSegundo(RUTA, app ? { accion: "activar", codigo } : { accion: "preparar", clave });
    setOcupado(false);
    setCodigo("");
    if (r.ok && r.codigos) return setCodigos(r.codigos);
    if (r.ok && r.clave && r.qr) {
      setClave("");
      return setApp({ clave: r.clave, qr: r.qr });
    }
    if (r.error === "enlace") setApp(null);
    setError(textoErrorSegundo(r));
  }

  if (codigos)
    return (
      <PantallaAcceso titulo={T.tituloCodigos} subtitulo={T.subtituloCodigos}>
        <CodigosRecuperacion codigos={codigos} />
        {/* Recarga completa: la sesión tiene una cookie nueva. */}
        <button type="button" className="btn btn-primario btn-lg" onClick={() => window.location.assign(obligatorio ? RUTA_INICIO : RUTA_CUENTA)}>{T.guardados}</button>
      </PantallaAcceso>
    );
  return (
    <PantallaAcceso titulo={app ? T.tituloEscanear : T.titulo} subtitulo={app ? T.subtituloEscanear : T.subtitulo}>
      {obligatorio && !app ? <div className="aviso-info"><Icono nombre="info" /><span>{T.obligatorio}</span></div> : null}
      <form className="acceso-f" onSubmit={enviar} method="post" noValidate>
        {app ? (
          <>
            <svg className="sp-qr" viewBox={`0 0 ${app.qr.lado} ${app.qr.lado}`} role="img" aria-label={T.altQr} shapeRendering="crispEdges"><path d={app.qr.trazo} /></svg>
            <p className="sp-clave">{T.sinCamara} <code>{app.clave}</code></p>
            <CampoCodigo id="codigo" etiqueta={T.codigoApp} valor={codigo} cambiar={setCodigo} error={error} />
          </>
        ) : <CampoClave id="clave" etiqueta={T.claveActual} valor={clave} cambiar={setClave} autoComplete="current-password" error={error} />}
        <button className="btn btn-primario btn-lg" type="submit" disabled={ocupado || !(app ? codigo : clave)}>{ocupado ? T.revisando : app ? T.activar : T.continuar}</button>
      </form>
      {obligatorio ? <BotonSalir clase="btn btn-texto" /> : <a className="btn btn-texto" href={RUTA_CUENTA}>Cancelar</a>}
    </PantallaAcceso>
  );
}
