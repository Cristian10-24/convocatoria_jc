// Lo que la agenda y la pantalla del jurado le piden al servidor, y el aviso de lo último que se guardó.
import type { AccionAgenda } from "../acciones";

const RUTA_API = "/api/admin/seleccion/entrevistas";
export type Fallo = { ok: false; status: number; mensaje: string };
const mensaje = (status: number): string =>
  status === 401 ? "Tu sesión terminó. Vuelve a entrar." : status === 403 ? "Tu usuario no tiene permiso para hacer esto." : status === 404 ? "Esa jornada ya no está. Recarga la página." : "No pudimos completar la acción. Revisa tu conexión e inténtalo otra vez.";

export async function pedir<T>(url: string, cuerpo?: object): Promise<{ ok: true; datos: T } | Fallo> {
  try {
    const r = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(20_000), ...(cuerpo ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) } : {}) });
    const datos = (await r.json().catch(() => ({}))) as T & { mensaje?: string; errores?: Record<string, string> };
    return r.ok ? { ok: true, datos } : { ok: false, status: r.status, mensaje: datos.mensaje ?? Object.values(datos.errores ?? {})[0] ?? mensaje(r.status) };
  } catch {
    return { ok: false, status: 0, mensaje: mensaje(0) };
  }
}
export const cambiar = (a: AccionAgenda) => pedir<{ aviso: string; n?: number }>(RUTA_API, a);

let texto = "";
const oyentes = new Set<() => void>();
export function avisar(t: string): void { texto = t; oyentes.forEach((f) => f()); }
export const leerAviso = (): string => texto;
export const oirAviso = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };
