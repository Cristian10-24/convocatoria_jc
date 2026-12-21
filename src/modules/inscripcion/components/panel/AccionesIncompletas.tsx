"use client";

// Tabla de incompletas con selección, envío de recordatorios y copia del mensaje de WhatsApp. El servidor vuelve a
// revisar todo (permiso, alcance, máximo de recordatorios, completadas y bajas).
import { Check, Copy, LoaderCircle, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type FilaVista = {
  id: string; nombre: string; correo: string; whatsapp: string; pais: string; paso: string; actividad: string; campana: string;
  recordatorios: number; noRecordar: boolean; pendiente: boolean; puedeRecordar: boolean; mensaje: string;
};

export default function AccionesIncompletas({ filas, puedeEnviar }: { filas: FilaVista[]; puedeEnviar: boolean }) {
  const router = useRouter();
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [copiada, setCopiada] = useState("");
  const recordables = filas.filter((f) => f.puedeRecordar);

  const alternar = (id: string) => setElegidas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todas = () => setElegidas((s) => (s.size === recordables.length ? new Set() : new Set(recordables.map((f) => f.id))));

  const enviar = async () => {
    if (!elegidas.size) return;
    setEnviando(true);
    setMensaje("");
    try {
      const r = await fetch("/api/admin/recordatorios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...elegidas] }), credentials: "same-origin" });
      const c = (await r.json().catch(() => ({}))) as { enviados?: number; omitidos?: number; fallidos?: number; desactivado?: boolean };
      if (!r.ok) setMensaje("No se pudo enviar. Intenta de nuevo en unos minutos.");
      else if (c.desactivado) setMensaje("El correo está desactivado (faltan las variables de Amazon SES): no se envió nada.");
      else setMensaje(`Enviados: ${c.enviados ?? 0}. Omitidos (ya completaron, pidieron no recibir o llegaron al máximo): ${c.omitidos ?? 0}. Fallidos: ${c.fallidos ?? 0}.`);
      setElegidas(new Set());
      router.refresh();
    } catch {
      setMensaje("Sin conexión. Intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  };

  const copiar = async (f: FilaVista) => {
    try {
      await navigator.clipboard.writeText(f.mensaje);
      setCopiada(f.id);
    } catch {
      setCopiada("");
    }
  };

  return (
    <section className="caja tb-caja" aria-labelledby="t-lista-inc">
      <div className="tb-cab">
        <h2 id="t-lista-inc" className="h-caja">{filas.length === 1 ? "1 persona" : `${filas.length} personas`}</h2>
        {puedeEnviar ? (
          <button id="enviar_recordatorios" type="button" className="btn btn-primario" onClick={() => void enviar()} disabled={enviando || !elegidas.size}>
            {enviando ? <LoaderCircle className="giro" /> : <Send />}
            {enviando ? "Enviando…" : `Enviar recordatorio (${elegidas.size})`}
          </button>
        ) : null}
        </div>
      <p role="status" aria-live="polite" className="tb-mensaje">{mensaje}</p>
      {filas.length === 0 ? <p className="t-vacio tb-vacio">No hay inscripciones incompletas con estos filtros.</p> : (
        <div className="tbl-marco" role="region" aria-labelledby="t-lista-inc" tabIndex={0}>
          <table className="tbl tb">
            <thead>
              <tr>
                {puedeEnviar ? <th scope="col"><input type="checkbox" aria-label="Elegir todas las que pueden recibir recordatorio" checked={recordables.length > 0 && elegidas.size === recordables.length} onChange={todas} /></th> : null}
                <th scope="col">Nombre y correo</th><th scope="col">WhatsApp</th><th scope="col">País</th><th scope="col">Último paso</th>
                <th scope="col">Última actividad</th><th scope="col">Campaña</th><th scope="col">Recordatorios</th><th scope="col"><span className="solo-lector">Mensaje de WhatsApp</span></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id}>
                  {puedeEnviar ? <td className="tb-marca"><input type="checkbox" aria-label={`Elegir a ${f.nombre}`} disabled={!f.puedeRecordar} checked={elegidas.has(f.id)} onChange={() => alternar(f.id)} /></td> : null}
                  <td className="tb-pri"><b>{f.nombre}</b>{f.pendiente ? <span className="chip mini c-info" style={{ marginLeft: 6 }}>pendiente</span> : null}<span className="sub-celda">{f.correo}</span></td>
                  <td className="i-num">{f.whatsapp || "—"}</td><td>{f.pais}</td><td><span className="tb-et">Último paso: </span>{f.paso}</td>
                  <td className="i-num"><span className="tb-et">Última actividad: </span>{f.actividad}</td><td><span className="tb-et">Campaña: </span>{f.campana}</td>
                  <td className="i-num"><span className="tb-et">Recordatorios: </span>{f.noRecordar ? "No quiere" : f.recordatorios}</td>
                  <td><button type="button" className="btn btn-texto" onClick={() => void copiar(f)}>{copiada === f.id ? <Check /> : <Copy />}{copiada === f.id ? "Copiado" : "Copiar mensaje"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
