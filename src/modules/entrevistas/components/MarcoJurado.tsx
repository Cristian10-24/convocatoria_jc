"use client";
// Marco de la pantalla del jurado: sin menú, solo su panel, el día, su nombre, el modo oscuro y salir.
import { Moon, Sun } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { COOKIE_TEMA, guardarPreferencia, type Tema } from "@/shared/ui/panel/preferencias";
import "@/shared/ui/marco-panel.css";
import "@/shared/ui/panel/componentes.css";
import "./entrevistas.css";
import "./jurado.css";

const OSCURO = "(prefers-color-scheme: dark)";
const suscribir = (f: () => void) => { const m = window.matchMedia(OSCURO); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };

export default function MarcoJurado({ titulo, detalle, nombre, papel, temaInicial, salir, children }: { titulo: string; detalle: string; nombre: string; papel: string; temaInicial?: Tema; salir: ReactNode; children: ReactNode }) {
  const [tema, setTema] = useState(temaInicial), delEquipo = useSyncExternalStore(suscribir, () => window.matchMedia(OSCURO).matches, () => false);
  const oscuro = tema ? tema === "oscuro" : delEquipo, texto = oscuro ? "Modo claro" : "Modo oscuro";
  function cambiar() { const nuevo: Tema = oscuro ? "claro" : "oscuro"; setTema(nuevo); guardarPreferencia(COOKIE_TEMA, nuevo); }
  return (
    <div className="ad marco en-jur" data-tema={tema}>
      <header className="en-jcab">
        <img src="/logo-jc-redondo.webp" alt="Jóvenes creaTIvos" width={44} height={39} />
        <div><b>{titulo}</b><span className="en-suave">{detalle}</span></div>
        <div className="en-jyo"><b>{nombre}</b><span className="en-suave">{papel}</span></div>
        <button type="button" className="btn-ico" aria-label={texto} title={texto} onClick={cambiar}>{oscuro ? <Sun /> : <Moon />}</button>
        {salir}
      </header>
      {children}
    </div>
  );
}
