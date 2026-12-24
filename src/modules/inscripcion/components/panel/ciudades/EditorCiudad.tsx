"use client";
// Panel para agregar o editar una ciudad. Las reglas se aplican en el servidor; aquí solo se muestran sus mensajes.
import { LoaderCircle, Plus, Save, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import type { ErroresCiudad } from "../../../ciudades/modelo";
import { ORDEN_PAISES } from "../../../formulario/modelo";

export type EdicionCiudad = { /** null: todavía no existe. */ id: string | null; pais: PaisSlug; nombre: string; cercanas: string; activa: boolean; inscritos: number };
export const ciudadNueva = (pais: PaisSlug): EdicionCiudad => ({ id: null, pais, nombre: "", cercanas: "", activa: true, inscritos: 0 });

type Props = { inicial: EdicionCiudad; ocupado: boolean; error: string; errores: ErroresCiudad; alCerrar: () => void; alGuardar: (e: EdicionCiudad) => void };
export default function EditorCiudad({ inicial, ocupado, error, errores, alCerrar, alGuardar }: Props) {
  const id = useId(), [e, setE] = useState(inicial), nueva = inicial.id === null;
  const falla = (k: keyof ErroresCiudad) => (errores[k] ? <span className="err" id={`${id}-${k}`} role="alert">{errores[k]}</span> : null);
  const marca = (k: keyof ErroresCiudad) => (errores[k] ? { "aria-invalid": true, "aria-describedby": `${id}-${k}` } : {});
  return (
    <Cajon abierto alCerrar={alCerrar} titulo={<h2>{nueva ? "Agregar ciudad" : `Editar ${inicial.nombre}`}</h2>} etiquetaCerrar="Cerrar sin guardar"
      pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={alCerrar}>Cancelar</button>
        <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => alGuardar(e)}>{ocupado ? <LoaderCircle className="giro" /> : nueva ? <Plus /> : <Save />}{nueva ? "Agregar ciudad" : "Guardar cambios"}</button></>}>
      {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      <label className="campo"><span className="lbl">País</span>
        <select className="input input-sm" value={e.pais} disabled={!nueva} onChange={(x) => setE({ ...e, pais: x.target.value as PaisSlug })}>{ORDEN_PAISES.map((p) => <option key={p} value={p}>{NOMBRE_PAIS[p]}</option>)}</select></label>
      <label className="campo"><span className="lbl">Ciudad</span>
        <input className="input input-sm" maxLength={60} autoComplete="off" value={e.nombre} {...marca("nombre")} onChange={(x) => setE({ ...e, nombre: x.target.value })} />{falla("nombre")}</label>
      <label className="campo"><span className="lbl">Ciudades cercanas</span>
        <textarea className="input" style={{ height: "auto", padding: "12px 14px", lineHeight: 1.45, resize: "vertical" }} rows={4} maxLength={6000} value={e.cercanas} {...marca("cercanas")} onChange={(x) => setE({ ...e, cercanas: x.target.value })} />
        <span className="ayuda">Sepáralas con comas. Quien vive en ellas asiste a esta sede.</span>{falla("cercanas")}</label>
      <label style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, fontSize: 16 }}><input type="checkbox" checked={e.activa} onChange={(x) => setE({ ...e, activa: x.target.checked })} />Mostrar esta ciudad en el formulario</label>
      {inicial.inscritos ? <p className="ayuda">Quienes ya se inscribieron conservan la ciudad que eligieron, aunque la cambies aquí.</p> : null}
    </Cajon>
  );
}
