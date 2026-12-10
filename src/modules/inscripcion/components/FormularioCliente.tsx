"use client";

// Carga el formulario solo en el navegador: así puede leer el avance de sessionStorage desde el primer dibujo.
// Mientras carga se ve la página de espera que ya viene en el HTML (#f-espera en PaginaInscripcion.tsx).
import dynamic from "next/dynamic";

const Formulario = dynamic(() => import("./Formulario"), { ssr: false, loading: () => null });

export default Formulario;
