"use client";
// Pestaña «Correos»: lo que se le envió a la persona y a su acudiente. Enviar otra vez pide confirmar.
import { CircleCheck, Mail, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import type { FilaCorreo } from "../tipos";
import { enviar } from "./enviar";

export default function CorreosFicha({ correos }: { correos: FilaCorreo[] }) {
  const router = useRouter();
  const [elegido, setElegido] = useState<FilaCorreo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState("");
  async function reenviar() {
    if (!elegido?.reenviar) return;
    setOcupado(true);
    setError("");
    const mensaje = await enviar(elegido.reenviar.url, elegido.reenviar.cuerpo);
    setOcupado(false);
    // También si falla: el estado del correo pudo cambiar.
    router.refresh();
    if (mensaje) return setError(mensaje);
    setListo(`Enviamos otra vez «${elegido.nombre}» a ${elegido.reenviar.a}.`);
    setElegido(null);
  }
  if (!correos.length) return <div className="estado"><Mail /><h3 className="h-caja">Todavía no hay correos</h3><p className="t-vacio">Aquí aparecerán los mensajes que se le envíen.</p></div>;
  return (
    <>
      <div role="status">{listo ? <div className="aviso-panel ok h-listo"><CircleCheck /><span className="aviso-panel-texto">{listo}</span></div> : null}</div>
      <table className="tbl tb h-correos" aria-label="Correos">
        <thead><tr><th scope="col">Correo</th><th scope="col">Para</th><th scope="col">Estado</th><th scope="col">Fecha</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
        <tbody>
          {correos.map((c) => (
            <tr key={c.id}>
              <td className="tb-pri"><b>{c.nombre}</b></td>
              <td className="h-para">{c.para}</td>
              <td><span className={c.estado.clase}>{c.estado.texto}</span>{c.motivo ? <div className="sub-celda">{c.motivo}</div> : null}</td>
              <td>{c.fecha}</td>
              <td className="tb-fin">{c.reenviar ? <MenuAcciones etiqueta={`Acciones de «${c.nombre}»`} acciones={[{ texto: "Enviar otra vez", icono: <Send />, hacer: () => { setError(""); setListo(""); setElegido(c); } }]} /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {elegido?.reenviar ? <Confirmacion titulo="¿Enviar otra vez este correo?" texto={`Le llega el mismo mensaje a la dirección que está en la ficha: ${elegido.reenviar.a}`} boton="Enviar otra vez" icono={<Send />} ocupado={ocupado} error={error}
        alConfirmar={() => void reenviar()} alCerrar={() => setElegido(null)} /> : null}
    </>
  );
}
