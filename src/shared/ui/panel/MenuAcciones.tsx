"use client";
// Menú de tres puntos de una fila. Las tablas se desplazan de lado y recortarían el menú, así que se ubica en la
// pantalla, junto al botón, y se cierra si la página se mueve.
import { EllipsisVertical } from "lucide-react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useDesplegable } from "./useDesplegable";

export type AccionMenu = { texto: string; icono: ReactNode; hacer: () => void; peligro?: boolean };

const ALTO_FILA = 44;

export default function MenuAcciones({ etiqueta, acciones }: { etiqueta: string; acciones: AccionMenu[] }) {
  const { abierto, setAbierto, caja, boton } = useDesplegable();
  const [lugar, setLugar] = useState<CSSProperties>({});
  useEffect(() => {
    if (!abierto) return;
    const inicial = boton.current?.getBoundingClientRect();
    const cerrar = () => {
      const r = boton.current?.getBoundingClientRect();
      if (!r || !inicial || Math.abs(r.top - inicial.top) > 2 || Math.abs(r.right - inicial.right) > 2) setAbierto(false);
    };
    window.addEventListener("scroll", cerrar, { capture: true, passive: true });
    window.addEventListener("resize", cerrar);
    return () => {
      window.removeEventListener("scroll", cerrar, { capture: true });
      window.removeEventListener("resize", cerrar);
    };
  }, [abierto, setAbierto, boton]);
  const alternar = () => {
    const r = boton.current!.getBoundingClientRect();
    const alto = acciones.length * ALTO_FILA + 18;
    const cabe = r.bottom + alto < window.innerHeight;
    setLugar({ position: "fixed", left: "auto", right: document.documentElement.clientWidth - r.right, top: cabe ? r.bottom + 4 : r.top - alto });
    setAbierto((v) => !v);
  };
  return (
    <div className="desplegable" ref={caja}>
      <button ref={boton} type="button" className="btn-ico" aria-label={etiqueta} title={etiqueta} aria-expanded={abierto} onClick={alternar}><EllipsisVertical /></button>
      {abierto ? (
        <div className="desplegable-menu" style={lugar}>
          {acciones.map((a) => (
            <button key={a.texto} type="button" className={a.peligro ? "fila-menu peligro" : "fila-menu"} onClick={() => { setAbierto(false); a.hacer(); }}>
              {a.icono}{a.texto}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
