"use client";
// Segundo paso del ingreso: el código de la app o uno de recuperación.
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { RUTA_LOGIN } from "../config/acceso";
import { TEXTOS_SEGUNDO as T, textoErrorSegundo } from "../config/textosSegundo";
import CampoCodigo from "./CampoCodigo";
import PantallaAcceso from "./PantallaAcceso";
import { pedirSegundo } from "./pedirSegundo";
import "./segundo.css";

export default function FormularioCodigo() {
  const [recuperacion, setRecuperacion] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || !codigo.trim()) return;
    setEnviando(true);
    setError("");
    const r = await pedirSegundo("/api/auth/codigo", { codigo });
    if (r.ok && r.destino) return window.location.assign(r.destino);
    if (r.error === "enlace") return window.location.assign(RUTA_LOGIN);
    setCodigo("");
    setError(r.error === "codigo" && recuperacion ? T.errRecuperacion : textoErrorSegundo(r));
    setEnviando(false);
  }

  return (
    <PantallaAcceso titulo={recuperacion ? T.tituloRecuperacion : T.tituloCodigo} subtitulo={recuperacion ? T.subtituloRecuperacion : T.subtituloCodigo}>
      <form className="acceso-f" onSubmit={enviar} method="post" noValidate>
        <CampoCodigo key={recuperacion ? "r" : "a"} id="codigo" etiqueta={recuperacion ? T.codigoRecuperacion : T.codigo} valor={codigo} cambiar={setCodigo}
          error={error} recuperacion={recuperacion} foco />
        <button className="btn btn-primario btn-lg" type="submit" disabled={enviando || !codigo.trim()}>{enviando ? T.revisando : T.continuar}</button>
        <button type="button" className="btn btn-texto" onClick={() => { setRecuperacion(!recuperacion); setCodigo(""); setError(""); }}>
          {recuperacion ? T.usarApp : T.usarRecuperacion}
        </button>
        {recuperacion ? <p className="ayuda">{T.sinNada}</p> : null}
        <Link className="btn btn-texto" href={RUTA_LOGIN}>{T.volver}</Link>
      </form>
    </PantallaAcceso>
  );
}
