"use client";
// Botón «Exportar» con los formatos adentro. Se cierra con Escape, al tocar fuera o al elegir.
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { useDesplegable } from "./useDesplegable";

export default function MenuExportar({ excel, csv }: { excel: string; csv?: string }) {
  const { abierto, setAbierto, caja, boton } = useDesplegable();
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
