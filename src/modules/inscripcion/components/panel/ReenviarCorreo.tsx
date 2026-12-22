"use client";
// Botón "Reenviar confirmación" del detalle (solo Administración; la API lo vuelve a comprobar).
// El resultado se anuncia en una región polite que ya existe en la página; "Enviando…" solo cambia el botón.
import { LoaderCircle, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function ReenviarCorreo({ id }: { id: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");

  async function reenviar() {
    setOcupado(true);
    setMensaje("");
    try {
      const res = await fetch(`/api/admin/inscritos/${id}/correo`, { method: "POST", credentials: "same-origin" });
      const cuerpo = (await res.json().catch(() => ({}))) as { enviados?: number; total?: number; desactivado?: boolean };
      if (!res.ok) setMensaje("No se pudo reenviar. Intenta de nuevo en unos minutos.");
      else if (cuerpo.desactivado) setMensaje("El correo está desactivado (faltan las variables de Amazon SES): quedó pendiente.");
      else if (cuerpo.enviados === cuerpo.total) setMensaje("Confirmación reenviada.");
      else setMensaje("SES no aceptó el envío. Revisa el último error en la tabla.");
      router.refresh();
    } catch {
      setMensaje("Sin conexión. Intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="d-correo-acciones">
      <button type="button" className="btn btn-borde" onClick={reenviar} disabled={ocupado}>
        {ocupado ? <LoaderCircle className="giro" /> : <Send />}
        {ocupado ? "Enviando…" : "Reenviar confirmación"}
      </button>
      <p role="status" aria-live="polite">{mensaje}</p>
    </div>
  );
}
