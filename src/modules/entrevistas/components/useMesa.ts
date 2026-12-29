"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mesa, type Almacen } from "../cola";
import type { AccionJurado, OpHecha, Tabla } from "../jurado";
import { pedir } from "./peticiones";

const CADA = 15_000, MAXIMA = 30_000;
export const enviarJurado = (n: number, a: AccionJurado) => pedir<{ ops?: OpHecha[] }>(`/api/jurado/${n}`, a);
export function almacenLocal(): Almacen | null {
  try { const a = window.localStorage; a.setItem("jc_ent", "1"); a.removeItem("jc_ent"); return a; } catch { return null; }
}
/** La tabla viva: guarda, envía, vuelve a leer cada 15 segundos y avisa si se quiere cerrar con algo sin enviar. */
export function useMesa(yo: string, inicial: Tabla) {
  const [mesa] = useState(() => new Mesa(yo, inicial, typeof window === "undefined" ? null : almacenLocal(), { leer: () => pedir<Tabla>(`/api/jurado/${inicial.n}`), enviar: (a) => enviarJurado(inicial.n, a) }));
  const estado = useSyncExternalStore(mesa.oir, mesa.ver, () => mesa.primera), reloj = useRef<number | undefined>(undefined), falla = useRef(0);
  const [girar] = useState(() => function vuelta(en = 0) {
    window.clearTimeout(reloj.current);
    reloj.current = window.setTimeout(async () => { const bien = await mesa.girar(); falla.current = bien ? 0 : falla.current + 1; vuelta(bien ? CADA : Math.min(MAXIMA, 2_000 * 2 ** falla.current)); }, en);
  });
  useEffect(() => {
    girar();
    const ya = () => girar(), alVolver = () => { if (document.visibilityState === "visible") girar(); };
    const alSalir = (e: BeforeUnloadEvent) => { if (mesa.ver().pendientes) e.preventDefault(); };
    window.addEventListener("online", ya); document.addEventListener("visibilitychange", alVolver); window.addEventListener("beforeunload", alSalir);
    return () => { window.clearTimeout(reloj.current); window.removeEventListener("online", ya); document.removeEventListener("visibilitychange", alVolver); window.removeEventListener("beforeunload", alSalir); };
  }, [mesa, girar]);
  return { mesa, estado, girar };
}
