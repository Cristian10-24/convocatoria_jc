"use client";

// Confirmación para no recibir más recordatorios. El token viene en la dirección (?t=...) y se manda al servidor.
import { useState } from "react";
import { RUTA_BAJA } from "../borradores/contrato";
import "./formulario.css";

type Estado = "listo" | "enviando" | "hecho" | "error";

export default function BajaRecordatorios() {
  const [estado, setEstado] = useState<Estado>("listo");
  const confirmar = async () => {
    setEstado("enviando");
    try {
      const token = new URLSearchParams(window.location.search).get("t") ?? "";
      const r = await fetch(RUTA_BAJA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      setEstado(r.ok ? "hecho" : "error");
    } catch {
      setEstado("error");
    }
  };
  return (
    <div className="jc fpg">
      <main className="wrap fw fcol" style={{ justifyContent: "center", minHeight: "70vh" }}>
        <section className="fcard" aria-labelledby="t-baja" style={{ maxWidth: 560 }}>
          <h1 id="t-baja" className="ft">Recordatorios de inscripción</h1>
          {estado === "hecho" ? (
            <p className="fs" role="status">Listo: no te enviaremos más recordatorios. Tu inscripción sigue disponible desde la página de la convocatoria.</p>
          ) : estado === "error" ? (
            <p className="fs" role="alert">El enlace no es válido o venció. Escríbenos a jovenescreativos@tocaunavida.org y lo resolvemos.</p>
          ) : (
            <>
              <p className="fs">Confirmá con el botón y no te enviaremos más recordatorios sobre tu inscripción a Jóvenes creaTIvos.</p>
              <button id="confirmar_baja" className="btn btn-pri btn-lg" type="button" onClick={() => void confirmar()} disabled={estado === "enviando"} style={{ marginTop: 20 }}>
                {estado === "enviando" ? "Guardando…" : "Sí, no quiero más recordatorios"}
              </button>
            </>
          )}
          <p className="f-legal"><a href="/privacidad">Política de privacidad</a></p>
        </section>
      </main>
    </div>
  );
}
