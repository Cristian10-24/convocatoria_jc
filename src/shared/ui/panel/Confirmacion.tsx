"use client";
// Confirmación de una acción del panel (en lugar de window.confirm). El foco empieza en «Volver», la opción segura.
// Mientras se guarda no se puede cerrar ni tocar dos veces.
import { LoaderCircle } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

type Props = {
  titulo: string;
  texto: string;
  /** Sin botón, solo informa: queda «Entendido». */
  boton?: string;
  /** Texto del botón que solo cierra. */
  textoCerrar?: string;
  icono?: ReactNode;
  peligro?: boolean;
  ocupado?: boolean;
  error?: string;
  /** Detalle entre el texto y los botones (qué cambia, un campo para confirmar). */
  children?: ReactNode;
  /** Falta algo para poder confirmar. */
  bloqueado?: boolean;
  alConfirmar?: () => void;
  alCerrar: () => void;
};

export default function Confirmacion({ titulo, texto, boton, textoCerrar, icono, peligro, ocupado, error, children, bloqueado, alConfirmar, alCerrar }: Props) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const volver = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    volver.current?.focus();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={children ? "confirmacion con-detalle" : "confirmacion"} role="alertdialog" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}
      onCancel={(e) => { e.preventDefault(); if (!ocupado) alCerrar(); }}>
      <h2 id={`${id}-t`}>{titulo}</h2>
      <p id={`${id}-d`}>{texto}</p>
      {children}
      {error ? <p className="err" role="alert">{error}</p> : null}
      <div className="confirmacion-pie">
        <button ref={volver} type="button" className="btn btn-borde" disabled={ocupado} onClick={alCerrar}>{textoCerrar ?? (boton ? "Volver" : "Entendido")}</button>
        {boton ? <button type="button" className={peligro ? "btn btn-peligro" : "btn btn-primario"} disabled={ocupado || bloqueado} onClick={alConfirmar}>
          {ocupado ? <LoaderCircle className="giro" /> : icono}
          {ocupado ? "Guardando…" : boton}
        </button> : null}
      </div>
    </dialog>
  );
}
