"use client";
// Lo último que se guardó. Sigue a la vista al pasar de la propuesta a la agenda.
import { CircleCheck, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { avisar, leerAviso, oirAviso } from "./peticiones";

export default function Listo() {
  const texto = useSyncExternalStore(oirAviso, leerAviso, () => "");
  return <div role="status">{texto ? <div className="aviso-panel ok en-listo"><CircleCheck /><span>{texto}</span><button type="button" className="btn-ico" aria-label="Cerrar el aviso" onClick={() => avisar("")}><X /></button></div> : null}</div>;
}
