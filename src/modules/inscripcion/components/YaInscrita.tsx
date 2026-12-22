"use client";

// En «Ya tienes una inscripción»: pide el enlace para verla. El enlace va al correo registrado, que no se muestra aquí:
// quien solo conoce el documento de otra persona no se entera de nada más.
import { useState } from "react";
import { MINUTOS_CONSULTA, RUTA_ENLACE, type RespuestaError } from "../api";
import { IU } from "../config/interfaz";
import { plantilla } from "../config/textos";
import type { TextoTrato } from "../config/tipos";

type Estado = "listo" | "enviando" | "enviado" | "limite" | "fallo";

export default function YaInscrita({ permiso, t }: { permiso: string; t: (x: TextoTrato) => string }) {
  const [estado, setEstado] = useState<Estado>("listo");
  const pedir = async () => {
    setEstado("enviando");
    try {
      const r = await fetch(RUTA_ENLACE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ permiso }), signal: AbortSignal.timeout(20_000) });
      const { error } = r.ok ? { error: undefined } : ((await r.json().catch(() => ({ error: "interno" }))) as RespuestaError);
      setEstado(r.ok ? "enviado" : error === "limite" ? "limite" : "fallo");
    } catch {
      setEstado("fallo");
    }
  };
  if (estado === "enviado") return <div className="aviso info" role="status" style={{ marginTop: 0 }}><span>{t(IU.duplicado.enviado)}</span></div>;
  return (
    <>
      <p style={{ fontSize: 16, lineHeight: 1.5, margin: 0 }}>{plantilla(t(IU.duplicado.enlace), { minutos: MINUTOS_CONSULTA })}</p>
      {estado === "limite" || estado === "fallo" ? <div className="aviso mal" role="alert" style={{ marginTop: 0 }}><span>{t(IU.duplicado[estado])}</span></div> : null}
      <button id="enviar_enlace" className="btn btn-pri btn-lg" type="button" onClick={() => void pedir()} disabled={estado === "enviando"}>{estado === "enviando" ? IU.duplicado.enviando : IU.duplicado.enviar}</button>
    </>
  );
}
