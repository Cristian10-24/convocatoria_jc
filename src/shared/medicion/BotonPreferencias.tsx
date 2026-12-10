"use client";

// "Preferencias de cookies": vuelve a abrir el banner para cambiar la decisión. Solo se dibuja si hay GTM
// configurado (lo decide quien lo monta, en el servidor).
import { EVENTO_PREFERENCIAS } from "./eventos";

export default function BotonPreferencias({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(EVENTO_PREFERENCIAS))}>
      Preferencias de cookies
    </button>
  );
}
