"use client";
// Lo que los contratos le piden al servidor, y el aviso de lo último que se guardó.
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Accion } from "../acciones";

const mensaje = (status: number): string =>
  status === 401 ? "Tu sesión terminó. Vuelve a entrar." : status === 403 ? "Tu usuario no tiene permiso para hacer esto." : "No pudimos completar la acción. Revisa tu conexión e inténtalo otra vez.";
type Respuesta<T> = { ok: true; datos: T } | { ok: false; mensaje: string };
async function enviar<T>(url: string, cuerpo: object): Promise<Respuesta<T>> {
  try {
    // `keepalive`: abrir WhatsApp puede dejar esta página atrás.
    const r = await fetch(url, { method: "POST", credentials: "same-origin", keepalive: true, signal: AbortSignal.timeout(65_000), headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
    const datos = (await r.json().catch(() => ({}))) as T & { mensaje?: string; errores?: Record<string, string> };
    return r.ok ? { ok: true, datos } : { ok: false, mensaje: datos.mensaje ?? Object.values(datos.errores ?? {})[0] ?? mensaje(r.status) };
  } catch {
    return { ok: false, mensaje: mensaje(0) };
  }
}
export const pedir = <T,>(a: Accion) => enviar<T>("/api/admin/seleccion/contratos", a);
export const comentar = (id: string, texto: string) => enviar<object>(`/api/admin/inscritos/${id}/comentarios`, { texto });

let texto = "";
const oyentes = new Set<() => void>();
export function avisar(t: string): void { texto = t; oyentes.forEach((f) => f()); }
export const leerAviso = (): string => texto;
export const oirAviso = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };

/** Guarda y vuelve a leer la página. Si falla, deja el mensaje. */
export function useCambio() {
  const router = useRouter(), [ocupado, setOcupado] = useState(false), [error, setError] = useState("");
  async function guardar(a: Accion, alTerminar: () => void) {
    setOcupado(true); setError("");
    const r = await pedir<{ aviso: string }>(a);
    setOcupado(false);
    if (!r.ok) return setError(r.mensaje);
    avisar(r.datos.aviso);
    alTerminar();
    router.refresh();
  }
  return { ocupado, error, setError, guardar };
}
/** Lee los estados en ZapSign hasta que no quede ninguno. null: salió bien. */
export async function actualizarTodo(): Promise<string | null> {
  const desde = Date.now();
  for (;;) {
    const r = await pedir<{ leidos: number; quedan: number }>({ accion: "actualizar", desde });
    if (!r.ok) return r.mensaje;
    if (!r.datos.quedan) return null;
    if (!r.datos.leidos) return "Algunos estados no se pudieron leer. Inténtalo otra vez en unos minutos.";
  }
}
