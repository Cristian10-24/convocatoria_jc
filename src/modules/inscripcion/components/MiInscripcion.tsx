"use client";

// Muestra una inscripción a su dueña o dueño. El token llega después de «#» y se quita de la dirección al abrir, para que no
// quede en el historial ni en la medición. Mismo aspecto que el resumen del formulario.
import { useEffect, useRef, useState } from "react";
import { CONTACTO } from "@/shared/config/sitio";
import { RUTA_CONSULTA, type VistaInscripcion } from "../api";
import "./formulario.css";

type Estado = "cargando" | "vencido" | "fallo" | VistaInscripcion;

export default function MiInscripcion() {
  const [estado, setEstado] = useState<Estado>("cargando");
  const token = useRef<string | null>(null);
  const cargar = async () => {
    try {
      const r = await fetch(RUTA_CONSULTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: token.current ?? "" }), signal: AbortSignal.timeout(20_000) });
      if (r.ok) setEstado(((await r.json()) as { inscripcion: VistaInscripcion }).inscripcion);
      else setEstado(r.status === 410 ? "vencido" : "fallo");
    } catch {
      setEstado("fallo");
    }
  };
  useEffect(() => {
    if (token.current !== null) return;
    token.current = window.location.hash.slice(1);
    window.history.replaceState(null, "", window.location.pathname);
    void cargar();
  }, []);

  const contacto = <a href={`mailto:${CONTACTO.correo}`}>{CONTACTO.correo}</a>;
  return (
    <div className="jc fpg">
      <main className="wrap fw fcol" style={{ justifyContent: "center", minHeight: "70vh", paddingBlock: 32 }}>
        <section className="fcard sin-barra" aria-labelledby="t-mi" aria-busy={estado === "cargando"} style={{ maxWidth: 720 }}>
          <h1 id="t-mi" className="ft">Mi inscripción</h1>
          {estado === "cargando" ? <p className="fs" role="status">Buscando tu inscripción…</p>
            : estado === "vencido" ? <p className="fs" role="alert">Este enlace venció o no es válido. Si tu correo es reciente, abre otra vez el enlace desde ahí. Para recibir uno nuevo, entra al formulario de tu país y escribe tus datos personales: te ofreceremos enviarlo.</p>
            : estado === "fallo" ? (
              <>
                <p className="fs" role="alert">No pudimos cargar tu inscripción. Revisa tu conexión.</p>
                <button className="btn btn-pri btn-lg" type="button" style={{ marginTop: 20 }} onClick={() => { setEstado("cargando"); void cargar(); }}>Intentar de nuevo</button>
              </>
            ) : (
              <>
                <p className="fs">{estado.nombre}, recibimos tu inscripción en {estado.pais} el {estado.fecha}. Tu número es <strong>{estado.radicado}</strong>.</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 28 }}>
                  {estado.secciones.map((s) => (
                    <div key={s.titulo} className="res">
                      <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{s.titulo}</h2>
                      <dl style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                        {s.filas.map((f) => <div key={f.etiqueta} className="fila-res"><dt>{f.etiqueta}</dt><dd style={{ overflowWrap: "anywhere" }}>{f.valor}</dd></div>)}
                      </dl>
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: 15, lineHeight: 1.5, marginTop: 20 }}>Por privacidad, aquí no aparecen todas tus respuestas. Para corregir un dato, escribe a {contacto} con tu número de inscripción.</p>
              </>
            )}
        </section>
      </main>
    </div>
  );
}
