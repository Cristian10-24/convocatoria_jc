"use client";
// Acceso de una persona. Las credenciales se piden al servidor solo al tocar «Mostrar»: quedan fuera de la página, y cada
// consulta queda registrada. Al cerrar el panel se olvidan.
import { Eye, EyeOff, KeyRound, LoaderCircle, TriangleAlert } from "lucide-react";
import { useState } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import { textoError } from "./peticiones";

type Acceso = { usuario: string; clave: string; enlace: string };

export default function VerAcceso({ id, nombre, radicado }: { id: string; nombre: string; radicado: string }) {
  const [abierto, setAbierto] = useState(false);
  const [acceso, setAcceso] = useState<Acceso | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const cerrar = () => { setAbierto(false); setAcceso(null); setError(""); };

  async function mostrar() {
    setCargando(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/seleccion/accesos/${id}`, { method: "POST", credentials: "same-origin" });
      if (res.ok) setAcceso((await res.json()) as Acceso);
      else setError(res.status === 404 ? "Esta persona ya no tiene acceso. Recarga la página." : textoError(res.status));
    } catch { setError(textoError(0)); }
    setCargando(false);
  }
  const OCULTO = "••••••••";
  return (
    <>
      <button type="button" className="btn-ico" aria-haspopup="dialog" aria-label={`Ver el acceso de ${nombre}`} title="Ver acceso" onClick={() => setAbierto(true)}><KeyRound /></button>
      <Cajon abierto={abierto} alCerrar={cerrar} titulo={<h2>Acceso a la prueba</h2>} etiquetaCerrar="Cerrar" cerrarFuera
        pie={acceso ? <button type="button" className="btn btn-borde" onClick={() => setAcceso(null)}><EyeOff />Ocultar</button>
          : <button type="button" className="btn btn-primario" disabled={cargando} onClick={() => void mostrar()}>{cargando ? <LoaderCircle className="giro" /> : <Eye />}Mostrar</button>}>
        <div className="se-persona"><b>{nombre}</b><span className="sub-celda">{radicado}</span></div>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        <dl className="se-acceso" aria-live="polite">
          <div><dt>Usuario</dt><dd>{acceso?.usuario ?? OCULTO}</dd></div>
          <div><dt>Contraseña</dt><dd>{acceso?.clave ?? OCULTO}</dd></div>
          <div><dt>Enlace</dt><dd>{acceso?.enlace ?? OCULTO}</dd></div>
        </dl>
        <p className="ayuda">Cada vez que alguien muestra un acceso queda registrado quién fue y cuándo.</p>
      </Cajon>
    </>
  );
}
