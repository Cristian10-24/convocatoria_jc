"use client";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_COMENTARIO } from "../config";
import { enviar } from "./enviar";

export default function Comentar({ id }: { id: string }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function guardar() {
    setOcupado(true);
    setError("");
    const mensaje = await enviar(`/api/admin/inscritos/${id}/comentarios`, { texto });
    setOcupado(false);
    if (mensaje) return setError(mensaje);
    setTexto("");
    router.refresh();
  }
  return (
    <form className="h-comentar" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
      <label className="campo"><span className="lbl">Escribe un comentario</span>
        <textarea className="input" rows={3} maxLength={MAX_COMENTARIO} value={texto} onChange={(e) => { setTexto(e.target.value); setError(""); }} /></label>
      {error ? <p className="err" role="alert">{error}</p> : null}
      <div><span className="ayuda">Lo ve todo el equipo, con tu nombre y la fecha.</span>
        <button type="submit" className="btn btn-borde" disabled={ocupado || !texto.trim()}>{ocupado ? <LoaderCircle className="giro" /> : null}Comentar</button></div>
    </form>
  );
}
