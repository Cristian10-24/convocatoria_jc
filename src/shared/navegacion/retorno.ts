// Retorno al formulario: mientras alguien llena el formulario, se anota (en este navegador) a qué inscripción volver.
// /privacidad lo lee para cambiar «Volver a la convocatoria» por «Volver a mi inscripción», que lleva al paso donde
// estaba con todo lo escrito (?continuar=1). Solo guarda la ruta del formulario y la fecha: nunca datos de la persona.
// Se borra al enviar la inscripción o al empezar de nuevo. Todo en try/catch: sin almacenamiento no pasa nada.
export const CLAVE_RETORNO = "convocatoria:retorno";
/** Igual que el avance del formulario: pasado ese plazo ya no hay nada que retomar. */
export const DIAS_RETORNO = 7;
export const PARAM_CONTINUAR = "continuar";

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const local = (): Almacen | undefined => {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

/** La ruta debe ser la de un formulario de país (/inscripcion/<país>): nada de otras rutas ni de otros sitios. */
const esRutaFormulario = (r: unknown): r is string => typeof r === "string" && /^\/inscripcion\/[a-z]{2,12}$/.test(r);

export function marcarRetorno(ruta: string, almacen = local(), ahora = Date.now()): void {
  if (!esRutaFormulario(ruta)) return;
  try {
    almacen?.setItem(CLAVE_RETORNO, JSON.stringify({ ruta, t: ahora }));
  } catch {
    /* sin almacenamiento */
  }
}

export function borrarRetorno(almacen = local()): void {
  try {
    almacen?.removeItem(CLAVE_RETORNO);
  } catch {
    /* nada que borrar */
  }
}

/** Dirección para volver a la inscripción (con ?continuar=1), o null si no hay una inscripción en curso. */
export function leerRetorno(almacen = local(), ahora = Date.now()): string | null {
  try {
    const g = JSON.parse(almacen?.getItem(CLAVE_RETORNO) ?? "null") as { ruta?: unknown; t?: unknown } | null;
    if (!g || !esRutaFormulario(g.ruta) || typeof g.t !== "number" || ahora - g.t > DIAS_RETORNO * 864e5 || g.t > ahora + 864e5) return null;
    return `${g.ruta}?${PARAM_CONTINUAR}=1`;
  } catch {
    return null;
  }
}
