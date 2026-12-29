"use client";
// Piezas que comparten los paneles de la selección final.
import { CircleAlert, CircleCheck, LoaderCircle, Save, X } from "lucide-react";
import { useId, useSyncExternalStore, type ReactNode } from "react";
import { avisar, leerAviso, oirAviso } from "./peticiones";

export function Listo() {
  const texto = useSyncExternalStore(oirAviso, leerAviso, () => "");
  return <div role="status" className="fn-listo">{texto ? <div className="aviso-panel ok"><CircleCheck /><span className="fn-crece">{texto}</span><button type="button" className="btn-ico" aria-label="Cerrar el aviso" onClick={() => avisar("")}><X /></button></div> : null}</div>;
}
export const Fallo = ({ texto }: { texto: string }) => (texto ? <div className="aviso-err" role="alert"><CircleAlert /><span>{texto}</span></div> : null);
export function Numero({ nombre, ayuda, valor, poner, sufijo = "", decimal }: { nombre: string; ayuda?: ReactNode; valor: string; poner: (v: string) => void; sufijo?: string; decimal?: boolean }) {
  return (
    <label className="fn-numero"><span>{nombre}{ayuda ? <span className="fn-suave">{ayuda}</span> : null}</span>
      <span className="fn-casilla"><input type="text" inputMode={decimal ? "decimal" : "numeric"} className="input input-sm" value={valor} onChange={(e) => poner(e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, "").slice(0, 5))} />{sufijo}</span></label>
  );
}
export function Motivo({ valor, poner }: { valor: string; poner: (v: string) => void }) {
  const id = useId();
  return <label className="campo"><span className="lbl">Motivo</span><textarea className="input fn-area" rows={3} maxLength={500} value={valor} aria-describedby={id} onChange={(e) => poner(e.target.value)} /><span className="ayuda" id={id}>Queda guardado con tu nombre y la fecha.</span></label>;
}
export function Opcion({ grupo, elegida, elegir, children }: { grupo: string; elegida: boolean; elegir: () => void; children: ReactNode }) {
  return <label className={elegida ? "fn-opcion elegida" : "fn-opcion"}><input type="radio" name={grupo} checked={elegida} onChange={elegir} />{children}</label>;
}
export function Pie({ cancelar, guardar, ocupado, bloqueado, texto = "Guardar", icono = <Save /> }: { cancelar: () => void; guardar: () => void; ocupado: boolean; bloqueado?: boolean; texto?: string; icono?: ReactNode }) {
  return <><button type="button" className="btn btn-borde" disabled={ocupado} onClick={cancelar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado || bloqueado} onClick={guardar}>{ocupado ? <LoaderCircle className="giro" /> : icono}{ocupado ? "Guardando…" : texto}</button></>;
}
