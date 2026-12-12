"use client";

// "Preferencias de cookies": abre el panel de preferencias (con la elección guardada, o todo lo opcional apagado). Solo aparece si la medición está
// activa en esta página (lo decide el script inicial); antes de montarse no dibuja nada (sin desajuste de hidratación).
import { useEffect, useState } from "react";
import { EVENTO_PREFERENCIAS } from "./eventos";

export default function BotonPreferencias({ className }: { className?: string }) {
  const [activo, setActivo] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- solo el navegador sabe si hay medición
    setActivo(!!(window as Window & { __jcMedicion?: boolean }).__jcMedicion);
  }, []);
  if (!activo) return null;
  return (
    <button type="button" id="preferencias_cookies" className={className} aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event(EVENTO_PREFERENCIAS))}>
      Preferencias de cookies
    </button>
  );
}
