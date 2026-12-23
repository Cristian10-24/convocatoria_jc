"use client";
// «Editar datos» de la ficha (solo Administración; la API lo vuelve a comprobar). Se envía solo lo que cambió.
import { Info, LoaderCircle, Pencil, Save, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import { EDITABLES_ACUDIENTE, EDITABLES_PERSONA, NOMBRE_EDITABLE, type CampoEditable, type DatosEditables } from "../../config/editables";
import type { Opcion } from "../../config/tipos";

type Props = { id: string; radicado: string; edicion: number; datos: DatosEditables; conAcudiente: boolean; relaciones: Opcion[] };
const TIPO: Partial<Record<CampoEditable, "email" | "tel">> = { correo: "email", acudienteCorreo: "email", whatsapp: "tel", telefonoAlterno: "tel", acudienteTelefono: "tel" };

export default function EditarDatos({ id, radicado, edicion, datos, conAcudiente, relaciones }: Props) {
  const router = useRouter(), base = useId();
  const [abierto, setAbierto] = useState(false);
  const [v, setV] = useState<DatosEditables>(datos);
  const [errores, setErrores] = useState<DatosEditables>({});
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [cambioCorreo, setCambioCorreo] = useState(false);

  function abrir() {
    setV(datos); setErrores({}); setError(""); setAbierto(true);
  }
  async function guardar() {
    const cambian = Object.fromEntries((Object.entries(v) as [CampoEditable, string][]).filter(([c, x]) => x !== (datos[c] ?? "")));
    if (!Object.keys(cambian).length) return setAbierto(false);
    setOcupado(true); setError(""); setErrores({});
    try {
      const res = await fetch(`/api/admin/inscritos/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ edicion, datos: cambian }), credentials: "same-origin" });
      const r = (await res.json().catch(() => ({}))) as { mensaje?: string; errores?: DatosEditables; campos?: CampoEditable[] };
      if (res.ok) {
        setAbierto(false);
        setCambioCorreo(Boolean(r.campos?.some((c) => c === "correo" || c === "acudienteCorreo")));
        router.refresh();
      } else if (r.errores) {
        setErrores(r.errores);
        setError("Revisa los datos marcados en rojo.");
      } else setError(r.mensaje ?? (res.status === 401 ? "Tu sesión terminó. Vuelve a entrar." : "No pudimos guardar. Inténtalo otra vez."));
    } catch { setError("No pudimos guardar. Revisa tu conexión e inténtalo otra vez."); }
    setOcupado(false);
  }

  const campo = (c: CampoEditable) => {
    if (c === "acudienteRelacionOtra" && v.acudienteRelacion !== "otro") return null;
    const e = errores[c], comun = { id: `${base}${c}`, className: "input input-sm", value: v[c] ?? "", "aria-invalid": Boolean(e), "aria-describedby": e ? `${base}${c}-e` : undefined };
    const poner = (x: string) => { setV((a) => ({ ...a, [c]: x })); setErrores((a) => ({ ...a, [c]: undefined })); };
    return (
      <div key={c} className="campo">
        <label className="lbl" htmlFor={comun.id}>{NOMBRE_EDITABLE[c]}</label>
        {c === "acudienteRelacion" ? <select {...comun} onChange={(ev) => poner(ev.target.value)}>{relaciones.map((o) => <option key={o.id} value={o.id}>{typeof o.etiqueta === "string" ? o.etiqueta : o.etiqueta.tu}</option>)}</select>
          : <input {...comun} type={TIPO[c] ?? "text"} maxLength={200} autoComplete="off" onChange={(ev) => poner(ev.target.value)} />}
        {e ? <span id={`${base}${c}-e`} className="err">{e}</span> : null}
      </div>
    );
  };
  return (
    <>
      <button type="button" className="btn btn-primario" onClick={abrir}><Pencil />Editar datos</button>
      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<><h2>Editar datos</h2><span className="sub-celda">{radicado}</span></>} etiquetaCerrar="Cerrar sin guardar"
        pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => setAbierto(false)}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void guardar()}>{ocupado ? <LoaderCircle className="giro" /> : <Save />}Guardar cambios</button></>}>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        {EDITABLES_PERSONA.map(campo)}
        {conAcudiente ? <section className="d-acudiente"><h3>Acudiente</h3>{EDITABLES_ACUDIENTE.map(campo)}</section> : null}
        <div className="aviso-info"><Info /><span>Las respuestas del formulario no se cambian aquí. El cambio queda en el historial con tu nombre.</span></div>
      </Cajon>
      {cambioCorreo ? <Confirmacion titulo="Datos guardados" texto="Los correos que ya salieron no se repiten solos. Si hace falta, envíalos otra vez desde la pestaña «Correos»." alCerrar={() => setCambioCorreo(false)} /> : null}
    </>
  );
}
