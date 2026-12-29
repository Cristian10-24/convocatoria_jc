"use client";
// Lo que la selección final le pide al servidor, y el aviso de lo último que se guardó.
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AccionFinal } from "../acciones";

const RUTA_API = "/api/admin/seleccion/final";
export type Fallo = { ok: false; status: number; mensaje: string };
const mensaje = (status: number): string =>
  status === 401 ? "Tu sesión terminó. Vuelve a entrar." : status === 403 ? "Tu usuario no tiene permiso para hacer esto." : "No pudimos completar la acción. Revisa tu conexión e inténtalo otra vez.";

export async function pedir<T>(url: string, cuerpo?: object): Promise<{ ok: true; datos: T } | Fallo> {
  try {
    const r = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(30_000), ...(cuerpo ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) } : {}) });
    const datos = (await r.json().catch(() => ({}))) as T & { mensaje?: string; errores?: Record<string, string> };
    return r.ok ? { ok: true, datos } : { ok: false, status: r.status, mensaje: datos.mensaje ?? Object.values(datos.errores ?? {})[0] ?? mensaje(r.status) };
  } catch {
    return { ok: false, status: 0, mensaje: mensaje(0) };
  }
}
export const verPersona = <T>(id: string) => pedir<T>(`${RUTA_API}?id=${id}`);

let texto = "";
const oyentes = new Set<() => void>();
export function avisar(t: string): void { texto = t; oyentes.forEach((f) => f()); }
export const leerAviso = (): string => texto;
export const oirAviso = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };

/** Guarda y vuelve a leer la página. Si falla, deja el mensaje. */
export function useCambio() {
  const router = useRouter(), [ocupado, setOcupado] = useState(false), [error, setError] = useState("");
  async function guardar(a: AccionFinal, alTerminar: () => void) {
    setOcupado(true); setError("");
    const r = await pedir<{ aviso: string }>(RUTA_API, a);
    setOcupado(false);
    if (!r.ok) return setError(r.mensaje);
    avisar(r.datos.aviso);
    alTerminar();
    router.refresh();
  }
  return { ocupado, error, setError, guardar };
}
/** Lo que se escribe en una casilla de números, con coma o con punto. Vacío o raro: NaN. */
export const aNumero = (t: string): number => (/^\d+([.,]\d+)?$/.test(t.trim()) ? Number(t.trim().replace(",", ".")) : NaN);
export const aTexto = (n: number | null): string => (n === null ? "" : String(n).replace(".", ","));
