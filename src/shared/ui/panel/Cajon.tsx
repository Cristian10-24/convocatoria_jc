"use client";
// Panel que entra por la derecha (menú del celular, filtros y edición). Es un <dialog> nativo con showModal(): atrapa
// el foco, cierra con Escape y devuelve el foco al botón que lo abrió. El contenido se monta solo mientras está abierto.
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

type Props = {
  abierto: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  etiquetaCerrar: string;
  children: ReactNode;
  pie?: ReactNode;
  clase?: string;
  /** Cierra también al tocar fuera. No se usa en formularios: se perderían los cambios. */
  cerrarFuera?: boolean;
};

export default function Cajon({ abierto, alCerrar, titulo, etiquetaCerrar, children, pie, clase, cerrarFuera }: Props) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    else if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog ref={ref} className={clase ? `cajon ${clase}` : "cajon"} aria-labelledby={id} onClose={(e) => e.target === ref.current && alCerrar()}
      onClick={(e) => { if (cerrarFuera && e.target === ref.current) ref.current?.close(); }}>
      {abierto ? (
        <div className="cajon-i">
          <div className="cajon-cab">
            <div id={id} className="cajon-titulo">{titulo}</div>
            <button type="button" className="btn-ico" aria-label={etiquetaCerrar} title={etiquetaCerrar} onClick={() => ref.current?.close()}><X /></button>
          </div>
          <div className="cajon-cuerpo">{children}</div>
          {pie ? <div className="cajon-pie">{pie}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
