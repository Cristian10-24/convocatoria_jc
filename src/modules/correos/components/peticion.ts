export type Respuesta<T> = { ok: true; datos: T } | { ok: false; mensaje: string; errores: Record<string, string> };
const ERROR: Record<number, string> = { 401: "Tu sesión terminó. Vuelve a entrar.", 403: "Tu usuario no tiene permiso para hacer esto.", 409: "Algo cambió mientras tanto y no hicimos nada. Recarga la página." };
export async function pedir<T>(ruta: "plantilla" | "prueba" | "envio" | "corregir", cuerpo: object): Promise<Respuesta<T>> {
  const falla = (status: number, d: { mensaje?: string; errores?: Record<string, string> } = {}) => ({ ok: false as const, errores: d.errores ?? {}, mensaje: d.mensaje ?? ERROR[status] ?? "No pudimos completar la acción. Revisa tu conexión e inténtalo otra vez." });
  try {
    const res = await fetch(`/api/admin/correos/${ruta}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), credentials: "same-origin" });
    const d = (await res.json().catch(() => ({}))) as T & { mensaje?: string; errores?: Record<string, string> };
    return res.ok ? { ok: true, datos: d } : falla(res.status, d);
  } catch {
    return falla(0);
  }
}
