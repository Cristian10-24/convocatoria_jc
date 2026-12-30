"use client";
// Asunto, mensaje y botón de un correo, con los datos que se llenan solos. Los errores salen mientras se escribe.
import { useId, useRef } from "react";
import { camposDe, errorTexto, llevaBoton, MAX, type Clave, type Texto } from "@/shared/correos/plantillas";

type Props = { clave: Clave; texto: Texto; alCambiar: (t: Texto) => void; ocupado?: boolean };
export default function EditorTexto({ clave, texto, alCambiar, ocupado }: Props) {
  const id = useId(), area = useRef<HTMLTextAreaElement>(null), error = errorTexto(clave, texto);
  const marca = (c: keyof Texto) => (error?.campo === c ? { "aria-invalid": true, "aria-describedby": `${id}-e` } : {});
  const falla = (c: keyof Texto) => (error?.campo === c ? <span className="err" id={`${id}-e`} role="status">{error.mensaje}</span> : null);
  const agregar = (campo: string) => {
    const x = `{${campo}}`, e = area.current, desde = e?.selectionStart ?? texto.cuerpo.length, hasta = e?.selectionEnd ?? desde;
    alCambiar({ ...texto, cuerpo: texto.cuerpo.slice(0, desde) + x + texto.cuerpo.slice(hasta) });
    requestAnimationFrame(() => { e?.focus(); e?.setSelectionRange(desde + x.length, desde + x.length); });
  };
  return (
    <>
      <label className="campo"><span className="lbl">Asunto</span><input className="input input-sm" maxLength={MAX.asunto} value={texto.asunto} disabled={ocupado} {...marca("asunto")} onChange={(e) => alCambiar({ ...texto, asunto: e.target.value })} />{falla("asunto")}</label>
      <div className="co-grupo">
        <label className="campo"><span className="lbl">Mensaje</span><textarea ref={area} className="input co-mensaje" rows={13} maxLength={MAX.cuerpo} value={texto.cuerpo} disabled={ocupado} {...marca("cuerpo")} onChange={(e) => alCambiar({ ...texto, cuerpo: e.target.value })} />{falla("cuerpo")}</label>
        <p className="ayuda">Datos que se llenan solos. Tócalos para agregarlos:</p>
        <div className="co-campos">{camposDe(clave).map((c) => <button key={c} type="button" className="btn btn-borde" disabled={ocupado} aria-label={`Agregar {${c}} al mensaje`} onClick={() => agregar(c)}>{`{${c}}`}</button>)}</div>
      </div>
      {llevaBoton(clave) ? (
        <label className="campo"><span className="lbl">Texto del botón</span><input className="input input-sm" maxLength={MAX.boton} value={texto.boton} disabled={ocupado} {...marca("boton")} onChange={(e) => alCambiar({ ...texto, boton: e.target.value })} />{falla("boton")}
          <span className="ayuda">{clave === "f1-si" ? "Abre la plataforma de la prueba. El enlace a la página de la fase 2 se agrega solo." : clave.startsWith("f5-") ? "Abre el contrato en ZapSign: el que ya empezó o, si no, la plantilla que le toca." : "Abre la página de la persona. El enlace es distinto para cada quien."}</span></label>
      ) : null}
    </>
  );
}
