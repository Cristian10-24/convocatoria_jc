"use client";

// Panel para leer la política de privacidad (y su anexo de cookies) sin salir del formulario: dentro del formulario,
// los enlaces a /privacidad (también los del aviso de cookies) abren este <dialog> en lugar de cambiar de página, así
// no se pierde el lugar. El contenido es el mismo /privacidad (estática): se pide una vez, se toma su documento
// (main.lg-doc) sin lo marcado con data-solo-pagina, y se muestra aquí. Si no se puede cargar, se abre en otra pestaña.
// Ctrl/Cmd/Mayús + clic o el botón del medio siguen abriendo la página aparte, como cualquier enlace.
import { useEffect, useRef, useState } from "react";
import "./panel-documento.css";

const RUTA = "/privacidad";
const SELECTOR = "main.lg-doc";
type Estado = "cargando" | "listo" | "error";

let cache: Promise<{ titulo: string; nodos: Node[] }> | null = null;

/** Pide /privacidad y devuelve el documento limpio (sin scripts ni lo que solo sirve en la página). */
function cargar(): Promise<{ titulo: string; nodos: Node[] }> {
  cache ??= fetch(RUTA, { credentials: "same-origin" })
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    })
    .then((html) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const main = doc.querySelector(SELECTOR);
      if (!main) throw new Error("sin documento");
      main.querySelectorAll("script, style, [data-solo-pagina]").forEach((n) => n.remove());
      const h1 = main.querySelector("h1");
      const titulo = h1?.textContent?.trim() || "Política de privacidad";
      h1?.remove();
      return { titulo, nodos: [...main.childNodes] };
    })
    .catch((e) => {
      cache = null;
      throw e;
    });
  return cache;
}

export default function PanelDocumento() {
  const dialogo = useRef<HTMLDialogElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<Estado>("cargando");
  const [titulo, setTitulo] = useState("Política de privacidad");

  useEffect(() => {
    const abrir = async (destino: URL) => {
      const d = dialogo.current;
      const c = cuerpo.current;
      if (!d || !c) return;
      if (!d.open) d.showModal();
      setEstado("cargando");
      try {
        const { titulo: t, nodos } = await cargar();
        c.replaceChildren(...nodos.map((n) => document.importNode(n, true)));
        setTitulo(t);
        setEstado("listo");
        const ancla = destino.hash ? c.querySelector(`#${CSS.escape(decodeURIComponent(destino.hash.slice(1)))}`) : null;
        requestAnimationFrame(() => (ancla ? ancla.scrollIntoView({ block: "start" }) : c.scrollTo({ top: 0 })));
      } catch {
        setEstado("error");
        d.close();
        window.open(destino.href, "_blank", "noopener");
      }
    };
    const alClic = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      // Enlaces internos del documento ya abierto (#seccion): se desplaza dentro del panel.
      if (cuerpo.current?.contains(a) && url.pathname === location.pathname && url.hash) {
        e.preventDefault();
        cuerpo.current.querySelector(`#${CSS.escape(decodeURIComponent(url.hash.slice(1)))}`)?.scrollIntoView({ block: "start" });
        return;
      }
      if (url.origin !== location.origin || url.pathname !== RUTA) return;
      e.preventDefault();
      void abrir(url);
    };
    // Captura: llega antes que cualquier otro manejador y funciona también dentro de otros <dialog>.
    document.addEventListener("click", alClic, true);
    return () => document.removeEventListener("click", alClic, true);
  }, []);

  return (
    <dialog ref={dialogo} className="pd" aria-labelledby="pd-titulo" aria-busy={estado === "cargando" || undefined}>
      <div className="pd-cab">
        <h1 id="pd-titulo">{titulo}</h1>
        <button type="button" className="pd-x" aria-label="Cerrar y volver a la inscripción" onClick={() => dialogo.current?.close()}>
          <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      {estado === "cargando" ? <p className="pd-cargando" role="status">Cargando…</p> : null}
      <div ref={cuerpo} className="pd-cuerpo" tabIndex={-1} hidden={estado !== "listo"} />
      <div className="pd-pie">
        <button type="button" className="pd-volver" onClick={() => dialogo.current?.close()}>Volver a mi inscripción</button>
      </div>
    </dialog>
  );
}
