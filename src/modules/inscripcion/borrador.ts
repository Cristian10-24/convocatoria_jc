// Avance del formulario guardado en este dispositivo (localStorage), por país: respuestas, paso actual, un
// identificador del borrador (el mismo que lleva el borrador del servidor) y el vencimiento (7 días desde el último
// guardado). Así, si la persona cierra la pestaña por error, puede retomar donde quedó.
// - Por privacidad en computadores compartidos NO se guardan los datos sociodemográficos (género, poblaciones e
//   ingresos): se vuelven a pedir al retomar.
// - Se borra al enviar la inscripción, al vencer o con «Empezar de nuevo».
// - Una marca en sessionStorage (la pestaña) dice qué borrador está en uso: al recargar o al volver de /privacidad en la
//   misma pestaña se retoma sin preguntar; en una visita nueva se pregunta «Continuar donde quedé» / «Empezar de nuevo».
// Todo va en try/catch: en modo privado o con el almacenamiento bloqueado, el formulario funciona igual (sin avance).
import type { PaisSlug } from "@/shared/config/paises";
import { Entrada, type Borrador } from "./schema";

export const DIAS_AVANCE = 7;
/** No se guardan en el dispositivo (se vuelven a pedir al retomar). */
export const CAMPOS_SENSIBLES = ["genero", "poblaciones", "poblacionOtra", "ingresos"] as const;

const clave = (pais: PaisSlug) => `convocatoria:avance:${pais}`;
const claveActivo = (pais: PaisSlug) => `convocatoria:avance-activo:${pais}`;
/** Formato anterior (sessionStorage, sin vencimiento). Se migra una vez y se borra. */
const claveAnterior = (pais: PaisSlug) => `convocatoria:inscripcion:${pais}`;

export type Avance = { id: string; datos: Borrador; paso?: string; guardado: number; vence: number };
type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const nuevoId = () => crypto.randomUUID();

function almacen(tipo: "local" | "sesion"): Almacen | undefined {
  try {
    return tipo === "local" ? localStorage : sessionStorage;
  } catch {
    return undefined;
  }
}

/** Quita los datos sociodemográficos. `extras`: ids de las preguntas agregadas en el panel que también lo son. */
export function sinSensibles(datos: Borrador, extras: readonly string[] = []): Borrador {
  const copia = { ...(datos as Record<string, unknown>) };
  for (const c of CAMPOS_SENSIBLES) delete copia[c];
  if (datos.extra) copia.extra = Object.fromEntries(Object.entries(datos.extra).filter(([id]) => !extras.includes(id)));
  return copia as Borrador;
}

/** Valida la forma: un avance viejo, manipulado o de otra versión del formulario no rompe nada. */
function datosValidos(d: unknown): Borrador | null {
  const forma = Entrada.partial().safeParse(d);
  return forma.success ? sinSensibles(forma.data as Borrador) : null;
}

/** El avance guardado de ese país, o null. Si venció, lo borra. */
export function leerAvance(pais: PaisSlug, ahora = Date.now(), local = almacen("local"), sesion = almacen("sesion")): Avance | null {
  try {
    migrarAnterior(pais, ahora, local, sesion);
    const crudo = local?.getItem(clave(pais));
    if (!crudo) return null;
    const j = JSON.parse(crudo) as Partial<Avance>;
    const datos = datosValidos(j.datos);
    if (!datos || typeof j.id !== "string" || !UUID.test(j.id) || typeof j.vence !== "number" || typeof j.guardado !== "number") {
      local?.removeItem(clave(pais));
      return null;
    }
    if (j.vence <= ahora) {
      borrarAvance(pais, local, sesion);
      return null;
    }
    return { id: j.id, datos, paso: typeof j.paso === "string" ? j.paso : undefined, guardado: j.guardado, vence: j.vence };
  } catch {
    return null;
  }
}

/** Guarda el avance (sin datos sociodemográficos) y renueva el vencimiento. */
export function guardarAvance(pais: PaisSlug, a: { id: string; datos: Borrador; paso?: string; /** Preguntas agregadas en el panel que no se guardan aquí. */ sensibles?: readonly string[] }, ahora = Date.now(), local = almacen("local")): void {
  try {
    const avance: Avance = { id: a.id, datos: sinSensibles(a.datos, a.sensibles), paso: a.paso, guardado: ahora, vence: ahora + DIAS_AVANCE * 864e5 };
    local?.setItem(clave(pais), JSON.stringify(avance));
  } catch {
    /* sin almacenamiento (o lleno): se sigue sin avance guardado */
  }
}

/** Borra el avance de ese país (y la marca de la pestaña). */
export function borrarAvance(pais: PaisSlug, local = almacen("local"), sesion = almacen("sesion")): void {
  try {
    local?.removeItem(clave(pais));
  } catch {
    /* nada que borrar */
  }
  try {
    sesion?.removeItem(claveActivo(pais));
    sesion?.removeItem(claveAnterior(pais));
  } catch {
    /* nada que borrar */
  }
}

/** ¿Esta pestaña ya estaba usando ese borrador? (recarga o vuelta desde /privacidad). */
export function enUsoEnEstaPestana(pais: PaisSlug, id: string, sesion = almacen("sesion")): boolean {
  try {
    return sesion?.getItem(claveActivo(pais)) === id;
  } catch {
    return false;
  }
}

export function marcarEnUso(pais: PaisSlug, id: string, sesion = almacen("sesion")): void {
  try {
    sesion?.setItem(claveActivo(pais), id);
  } catch {
    /* sin almacenamiento */
  }
}

export { nuevoId as nuevoIdBorrador };

/** Avance del formato anterior (sessionStorage, misma pestaña): pasa a localStorage como avance en uso. */
function migrarAnterior(pais: PaisSlug, ahora: number, local?: Almacen, sesion?: Almacen): void {
  const crudo = sesion?.getItem(claveAnterior(pais));
  if (!crudo) return;
  sesion?.removeItem(claveAnterior(pais));
  if (local?.getItem(clave(pais))) return;
  const j = JSON.parse(crudo) as { datos?: unknown; paso?: unknown };
  const datos = datosValidos(j.datos);
  if (!datos) return;
  const id = nuevoId();
  guardarAvance(pais, { id, datos, paso: typeof j.paso === "string" ? j.paso : undefined }, ahora, local);
  marcarEnUso(pais, id, sesion);
}

// ---------- Pase de inicio (ver plazo.ts): prueba firmada por el servidor de que empezó antes del cierre ----------
const clavePase = (pais: PaisSlug) => `convocatoria:pase:${pais}`;

export function leerPase(pais: PaisSlug, local = almacen("local")): string | undefined {
  try {
    return local?.getItem(clavePase(pais)) ?? undefined;
  } catch {
    return undefined;
  }
}

export function guardarPase(pais: PaisSlug, pase: string, local = almacen("local")): void {
  try {
    local?.setItem(clavePase(pais), pase);
  } catch {
    /* sin almacenamiento: queda el borrador del servidor como prueba */
  }
}

/** Al terminar la inscripción. «Empezar de nuevo» NO lo borra: la persona ya había empezado antes del cierre. */
export function borrarPase(pais: PaisSlug, local = almacen("local")): void {
  try {
    local?.removeItem(clavePase(pais));
  } catch {
    /* nada que borrar */
  }
}
