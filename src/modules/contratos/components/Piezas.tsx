"use client";
// Piezas de los contratos: avisos, el pie de los paneles, y poner al día los estados de ZapSign.
import { CircleAlert, CircleCheck, Copy, LoaderCircle, Mail, RefreshCw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { RUTA } from "../config";
import { actualizarTodo, avisar, leerAviso, oirAviso } from "./peticiones";

export function Listo() {
  const texto = useSyncExternalStore(oirAviso, leerAviso, () => "");
  return <div role="status" className="kt-listo">{texto ? <div className="aviso-panel ok"><CircleCheck /><span className="kt-crece">{texto}</span><button type="button" className="btn-ico" aria-label="Cerrar el aviso" onClick={() => avisar("")}><X /></button></div> : null}</div>;
}
export const Fallo = ({ texto }: { texto: string }) => (texto ? <div className="aviso-err" role="alert"><CircleAlert /><span>{texto}</span></div> : null);
export function Pie({ cancelar, guardar, ocupado, bloqueado, texto, icono }: { cancelar: () => void; guardar: () => void; ocupado: boolean; bloqueado?: boolean; texto: string; icono: ReactNode }) {
  return <><button type="button" className="btn btn-borde" disabled={ocupado} onClick={cancelar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado || bloqueado} onClick={guardar}>{ocupado ? <LoaderCircle className="giro" /> : icono}{ocupado ? "Guardando…" : texto}</button></>;
}
export function CambiarCiudad({ valor, opciones }: { valor: string; opciones: { id: string; nombre: string }[] }) {
  const router = useRouter();
  return <label><span className="solo-lector">Cambiar de ciudad</span><select className="input input-sm" value={valor} onChange={(e) => router.push(`${RUTA}?ciudad=${encodeURIComponent(e.target.value)}`)}>{opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}</select></label>;
}
/** Safari solo deja copiar justo después de tocar: por eso el enlace ya está en la página. */
export function Copiar({ url, nombre, corto }: { url: string; nombre: string; corto?: boolean }) {
  const [copiado, setCopiado] = useState<"" | "si" | "no">("");
  const copiar = () => void navigator.clipboard.writeText(url).then(() => setCopiado("si"), () => setCopiado("no"));
  const icono = copiado === "si" ? <CircleCheck /> : <Copy />;
  return <>{corto ? <button type="button" className="btn-ico" aria-label={`Copiar el enlace de ${nombre}`} title="Copiar enlace" onClick={copiar}>{icono}</button> : <button type="button" className="btn btn-borde" onClick={copiar}>{icono}{copiado === "si" ? "Copiado" : "Copiar enlace"}</button>}
    <span role="status" className={copiado === "no" ? "err" : "solo-lector"}>{copiado === "si" ? "Enlace copiado" : copiado === "no" ? "No se pudo copiar" : ""}</span></>;
}

function useActualizar() {
  const router = useRouter(), [ocupado, setOcupado] = useState(false);
  async function actualizar(callado = false): Promise<boolean> {
    setOcupado(true);
    const error = await actualizarTodo();
    setOcupado(false);
    if (!callado) avisar(error ?? "Los estados están al día con ZapSign.");
    router.refresh();
    return !error;
  }
  return { ocupado, actualizar };
}
/** `solo`: al abrir la página, si los estados son de hace rato, se ponen al día sin que nadie lo pida. */
export function Actualizar({ texto, solo }: { texto?: string; solo?: boolean }) {
  const { ocupado, actualizar } = useActualizar(), ya = useRef(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (solo && !ya.current) { ya.current = true; void actualizar(true); } }, [solo]);
  const icono = ocupado ? <LoaderCircle className="giro" /> : <RefreshCw />;
  return texto ? <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void actualizar()}>{icono}{texto}</button>
    : <button type="button" className="btn-ico" disabled={ocupado} aria-label="Actualizar ahora" title="Actualizar ahora" onClick={() => void actualizar()}>{icono}</button>;
}
/** Primero pone al día los estados: quien acaba de firmar no debe recibir un recordatorio. */
export function RecordarPorCorreo() {
  const router = useRouter(), { ocupado, actualizar } = useActualizar();
  return <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void actualizar(true).then((bien) => { if (bien) router.push("/admin/correos/preparar?envio=f5-rec"); })}>{ocupado ? <LoaderCircle className="giro" /> : <Mail />}{ocupado ? "Leyendo ZapSign…" : "Recordar por correo"}</button>;
}
