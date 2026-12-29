"use client";
// Guarda un cambio de la agenda, muestra el aviso y vuelve a pedir la página.
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AccionAgenda } from "../acciones";
import { avisar, cambiar } from "./peticiones";

export function useCambio() {
  const router = useRouter(), [ocupado, setOcupado] = useState(false), [error, setError] = useState("");
  async function guardar(a: AccionAgenda, despues: (n?: number) => void): Promise<void> {
    setOcupado(true); setError("");
    const r = await cambiar(a);
    setOcupado(false);
    if (!r.ok) return setError(r.mensaje);
    if (r.datos.aviso) avisar(r.datos.aviso);
    despues(r.datos.n);
    router.refresh();
  }
  return { ocupado, error, setError, guardar };
}
