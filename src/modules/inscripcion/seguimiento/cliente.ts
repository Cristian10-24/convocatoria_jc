// Seguimiento propio desde el navegador: un identificador de sesión al azar en sessionStorage (se pierde al cerrar la
// pestaña) y cada evento sale con navigator.sendBeacon, que no espera respuesta ni bloquea el formulario. Nunca lanza.
import { CuerpoSeguimiento, RUTA_SEGUIMIENTO } from "./contrato";

const CLAVE = "convocatoria:seguimiento";

/** Identificador anónimo de esta visita al formulario (UUID al azar). */
export function idSesion(): string | undefined {
  try {
    let id = sessionStorage.getItem(CLAVE);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
      id = crypto.randomUUID();
      sessionStorage.setItem(CLAVE, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

/** Envía un evento. Si el navegador no tiene sendBeacon, usa fetch con keepalive. */
export function seguir(cuerpo: Omit<CuerpoSeguimiento, "sesion"> & { sesion?: string }): void {
  try {
    if (!cuerpo.sesion) return;
    const r = CuerpoSeguimiento.safeParse(cuerpo);
    if (!r.success) return;
    // text/plain: tipo "simple", sendBeacon lo acepta sin restricciones; el servidor lo lee como JSON.
    const datos = new Blob([JSON.stringify(r.data)], { type: "text/plain;charset=UTF-8" });
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(RUTA_SEGUIMIENTO, datos)) return;
    void fetch(RUTA_SEGUIMIENTO, { method: "POST", body: datos, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch {
    /* el seguimiento nunca afecta el formulario */
  }
}
