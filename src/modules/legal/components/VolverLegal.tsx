"use client";

// Botón de volver de /privacidad. Si la persona venía llenando el formulario (retorno anotado en este navegador),
// dice «Volver a mi inscripción» y la lleva al paso donde estaba con todo lo escrito; si no, «Volver a la convocatoria».
// En el servidor se dibuja la versión general (la página sigue estática) y se ajusta al montarse.
import { useEffect, useState } from "react";
import { leerRetorno } from "@/shared/navegacion/retorno";

export const TEXTO_VOLVER = { convocatoria: "Volver a la convocatoria", inscripcion: "Volver a mi inscripción" } as const;

export default function VolverLegal({ className }: { className: string }) {
  const [retorno, setRetorno] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el retorno solo existe en el navegador
    setRetorno(leerRetorno());
  }, []);
  return <a className={className} href={retorno ?? "/"} data-solo-pagina="">{retorno ? TEXTO_VOLVER.inscripcion : TEXTO_VOLVER.convocatoria}</a>;
}
