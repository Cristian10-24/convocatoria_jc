"use client";
// Los códigos de recuperación, que se ven una sola vez: copiarlos o descargarlos.
import { Copy, Download } from "lucide-react";
import { useState } from "react";
import { TEXTOS_SEGUNDO as T } from "../config/textosSegundo";
import "./segundo.css";

export default function CodigosRecuperacion({ codigos }: { codigos: string[] }) {
  const [copiados, setCopiados] = useState(false);
  const descargar = () => {
    const url = URL.createObjectURL(new Blob([`Panel de Jóvenes creaTIvos: códigos de recuperación\nCada uno sirve una sola vez.\n\n${codigos.join("\n")}\n`], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "codigos-recuperacion-panel.txt" });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="sp-codigos">
      <ul>{codigos.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
      <div className="sp-acciones">
        <button type="button" className="btn btn-borde" onClick={() => navigator.clipboard?.writeText(codigos.join("\n")).then(() => setCopiados(true), () => {})}>
          <Copy />{copiados ? T.copiados : T.copiar}
        </button>
        <button type="button" className="btn btn-borde" onClick={descargar}><Download />{T.descargar}</button>
      </div>
    </div>
  );
}
