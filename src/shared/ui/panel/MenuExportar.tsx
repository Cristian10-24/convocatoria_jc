"use client";
// Botón «Exportar» con los formatos adentro. Se cierra con Escape, al tocar fuera o al elegir.
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export default function MenuExportar({ excel, csv }: { excel: string; csv?: string }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: Event) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierto(false);
      boton.current?.focus();
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("focusin", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("focusin", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);
  const cerrar = () => setAbierto(false);
  return (
    <div className="desplegable" ref={caja}>
      <button ref={boton} type="button" className="btn btn-borde" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <Download />Exportar<ChevronDown />
      </button>
      {abierto ? (
        <div className="desplegable-menu">
          <a className="fila-menu" href={excel} download onClick={cerrar}><FileSpreadsheet />Excel (.xlsx)</a>
          {csv ? <a className="fila-menu" href={csv} download onClick={cerrar}><FileText />CSV (.csv)</a> : null}
        </div>
      ) : null}
    </div>
  );
}
