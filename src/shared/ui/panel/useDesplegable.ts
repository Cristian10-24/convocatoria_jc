"use client";
// Abrir y cerrar un menú desplegable: se cierra con Escape (y devuelve el foco al botón), al tocar fuera o al salir
// con el teclado.
import { useEffect, useRef, useState } from "react";

export function useDesplegable() {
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
  return { abierto, setAbierto, caja, boton };
}
