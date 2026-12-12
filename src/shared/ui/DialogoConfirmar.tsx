"use client";

// Diálogo de confirmación con el diseño de la plataforma (en lugar de window.confirm). Es el mismo patrón del panel de
// cookies: <dialog> nativo con showModal(), que ya atrapa el foco, cierra con Escape y devuelve el foco al botón que lo
// abrió. El foco empieza en «Cancelar» (la opción segura). Cerrar de cualquier forma que no sea confirmar es cancelar.
import { useEffect, useId, useRef } from "react";
import "./dialogo-confirmar.css";

export type TextosConfirmar = { titulo: string; texto: string; si: string; cancelar: string };

export default function DialogoConfirmar({
  abierto,
  textos,
  alConfirmar,
  alCerrar,
}: {
  abierto: boolean;
  textos: TextosConfirmar;
  alConfirmar: () => void;
  alCerrar: () => void;
}) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const confirmado = useRef(false);
  const cancelar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) {
      confirmado.current = false;
      d.showModal();
      // showModal enfoca el primer botón; el foco empieza en «Cancelar», la opción segura. (autoFocus de React no sirve
      // aquí: enfoca al montar, con el diálogo todavía cerrado, y no deja el atributo que lee showModal.)
      cancelar.current?.focus();
    } else if (!abierto && d.open) d.close();
  }, [abierto]);

  // El evento close llega con Escape, con «Cancelar» y al confirmar: solo la confirmación ejecuta la acción.
  const alCerrarDialogo = () => {
    if (confirmado.current) alConfirmar();
    else alCerrar();
  };

  return (
    <dialog ref={dialogo} className="dc" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} onClose={alCerrarDialogo}>
      <h1 id={`${id}-t`} className="dc-t">{textos.titulo}</h1>
      <p id={`${id}-d`} className="dc-d">{textos.texto}</p>
      <div className="dc-b">
        <button
          type="button"
          className="dc-btn dc-ter"
          data-accion="confirmar"
          onClick={() => {
            confirmado.current = true;
            dialogo.current?.close();
          }}
        >
          {textos.si}
        </button>
        <button type="button" className="dc-btn dc-pri" data-accion="cancelar" ref={cancelar} onClick={() => dialogo.current?.close()}>
          {textos.cancelar}
        </button>
      </div>
    </dialog>
  );
}
