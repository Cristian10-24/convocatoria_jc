"use client";
// Un Excel por panel, con las hojas de siempre.
import { ChevronDown, Download, FileSpreadsheet } from "lucide-react";
import { useDesplegable } from "@/shared/ui/panel/useDesplegable";
import { nombrePanel } from "../config";

export default function Exportar({ n, paneles }: { n: number; paneles: number }) {
  const { abierto, setAbierto, caja, boton } = useDesplegable();
  return (
    <div className="desplegable" ref={caja}>
      <button ref={boton} type="button" className="btn btn-borde" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}><Download />Exportar<ChevronDown /></button>
      {abierto ? <div className="desplegable-menu">{Array.from({ length: paneles }, (_, p) => <a key={p} className="fila-menu" href={`/api/admin/seleccion/entrevistas/exportar?n=${n}&panel=${p}`} download onClick={() => setAbierto(false)}><FileSpreadsheet />{nombrePanel(p)}, Excel</a>)}</div> : null}
    </div>
  );
}
