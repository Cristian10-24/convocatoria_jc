// Inventario de cookies y almacenamiento del navegador del sitio: la fuente única de las tablas «Ver cookies» del panel
// de preferencias y del anexo de cookies de /privacidad. Verificado con un escaneo real (ver docs/cookies.md); si se
// agrega o quita una herramienta, se actualiza aquí, se repite el escaneo y la versión del aviso cambia sola (se vuelve
// a preguntar a todos).
import type { Txt } from "./textosConsentimiento";

/** cookie · local (localStorage) · sesion (sessionStorage, se borra al cerrar la pestaña) · servicio (externo, sin
 *  cookies observadas en nuestro dominio). */
export type TipoAlmacen = "cookie" | "local" | "sesion" | "servicio";
export type FilaCookie = {
  nombre: string;
  tipo: TipoAlmacen;
  /** Dominio cuando no es el del sitio (p. ej. facebook.com). */
  dominio?: string;
  de: string;
  para: Txt;
  dura: string;
};
export type IdCategoria = "necesarias" | "analitica" | "publicidad";

export const INVENTARIO: Record<IdCategoria, FilaCookie[]> = {
  necesarias: [
    {
      nombre: "Avance del formulario", tipo: "local", de: "Fundación ROFÉ",
      para: {
        tu: "Guardar tus respuestas y el paso en que vas para que puedas retomar la inscripción si cierras la página por error. No guarda género, poblaciones ni ingresos.",
        vos: "Guardar tus respuestas y el paso en que vas para que puedas retomar la inscripción si cerrás la página por error. No guarda género, poblaciones ni ingresos.",
      },
      dura: "7 días o hasta enviar la inscripción",
    },
    {
      nombre: "Identificador de visita", tipo: "sesion", de: "Fundación ROFÉ",
      para: { tu: "Contar, sin saber quién eres, cuántas personas llegan a cada paso del formulario.", vos: "Contar, sin saber quién sos, cuántas personas llegan a cada paso del formulario." },
      dura: "Hasta cerrar la pestaña",
    },
    { nombre: "jc_consentimiento_v2", tipo: "local", de: "Fundación ROFÉ", para: "Recordar tu elección de cookies.", dura: "6 meses" },
    {
      nombre: "Cloudflare Turnstile", tipo: "servicio", dominio: "challenges.cloudflare.com", de: "Cloudflare",
      para: "Verificar que el envío del formulario no lo hace un robot. En nuestras pruebas no dejó cookies ni datos en tu navegador.",
      dura: "Solo mientras se hace la verificación",
    },
    { nombre: "__Host-jc_sesion", tipo: "cookie", de: "Fundación ROFÉ", para: "Mantener abierta la sesión del panel (solo para el equipo de la Fundación).", dura: "12 horas" },
  ],
  analitica: [
    { nombre: "_ga", tipo: "cookie", de: "Google (Google Analytics 4)", para: "Distinguir visitas de forma seudónima.", dura: "13 meses" },
    { nombre: "_ga_<identificador>", tipo: "cookie", de: "Google (Google Analytics 4)", para: "Mantener el estado de la visita.", dura: "13 meses" },
  ],
  publicidad: [
    { nombre: "_fbp", tipo: "cookie", de: "Meta Platforms", para: "Identificar el navegador para medir los anuncios.", dura: "90 días" },
    { nombre: "_fbc", tipo: "cookie", de: "Meta Platforms", para: "Recordar desde qué anuncio llegaste.", dura: "90 días" },
    { nombre: "lastExternalReferrer", tipo: "local", de: "Meta Platforms", para: "Recordar de qué sitio llegaste para atribuir la visita a un anuncio.", dura: "Hasta que quites Publicidad o borres los datos del sitio" },
    { nombre: "lastExternalReferrerTime", tipo: "local", de: "Meta Platforms", para: "Recordar cuándo llegaste desde ese sitio.", dura: "Hasta que quites Publicidad o borres los datos del sitio" },
    { nombre: "fr", tipo: "cookie", dominio: "facebook.com", de: "Meta Platforms", para: "Medir y mostrar anuncios (solo si tu navegador permite cookies de terceros).", dura: "90 días" },
  ],
};

/** Nota bajo el nombre en el panel. */
export function notaTipo(f: FilaCookie): string | undefined {
  if (f.tipo === "servicio") return "Servicio externo, no es una cookie";
  if (f.dominio && f.tipo === "cookie") return `En ${f.dominio}`;
  if (f.tipo === "local") return "Almacenamiento local, no es una cookie";
  if (f.tipo === "sesion") return "Almacenamiento de la pestaña, no es una cookie";
  return undefined;
}

/** Nombre como aparece en el anexo de /privacidad: «jc_consentimiento_v2 (almacenamiento local)». */
export function nombreAnexo(f: FilaCookie): string {
  if (f.tipo === "local") return `${f.nombre} (almacenamiento local)`;
  if (f.tipo === "sesion") return `${f.nombre} (almacenamiento de la pestaña)`;
  if (f.tipo === "servicio") return `${f.nombre} (servicio externo, no es una cookie)`;
  if (f.dominio) return `${f.nombre} (en ${f.dominio})`;
  return f.nombre;
}

/** Hash corto y estable (djb2) de un texto. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Versión del aviso: cambia si cambia el texto del aviso (EDICION_AVISO) o la lista de cookies (nombres, dueños y
 *  duraciones). Una elección guardada con otra versión no vale: se vuelve a preguntar. */
export const EDICION_AVISO = "2027-1";
export const VERSION_AVISO = `${EDICION_AVISO}.${hash(JSON.stringify(Object.entries(INVENTARIO).map(([c, fs]) => [c, fs.map((f) => [f.nombre, f.tipo, f.de, f.dura])])))}`;
