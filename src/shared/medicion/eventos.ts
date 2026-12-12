// Plan de medición (GTM → GA4 y Meta Pixel). El sitio solo escribe en el dataLayer; GTM decide qué envía a cada
// herramienta y solo lo hace con el consentimiento de la persona (Consent Mode). Lo usan las landings y el
// formulario, por eso vive en shared/.
//
// Regla de privacidad: al dataLayer solo llegan los parámetros de PARAMETROS (lista blanca). Nunca nombre, correo,
// teléfono, documento ni respuestas del formulario. El número de inscripción viaja solo en inscripcion_exitosa.
import { CODIGO_MEDICION, PAISES, SEGMENTO_URL } from "@/shared/config/paises";

export const EVENTOS = [
  // Páginas
  "pagina_vista", // cada página (GA4 page_view · Meta PageView)
  "view_content", // landing visible (Meta ViewContent)
  // Landings (clics marcados con data-track)
  "cta_inscribirme", "cta_pais", "cta_avisame", "cta_redes", "requisito_marcado", "galeria_foto", "aviso_apertura",
  // Formulario
  "inscripcion_abierta", "pais_seleccionado", "ciudad_seleccionada", "paso_visto", "paso_completado", "error_validacion",
  "paso_anterior", // vuelve al paso anterior con «Anterior»
  "inscripcion_retomada", // abre el formulario con un borrador guardado
  "inscripcion_enviada", // GA4 · Meta Lead
  "inscripcion_exitosa", // GA4 (conversión) · Meta CompleteRegistration
  "error_envio", "inscripcion_abandonada", "compartir",
  // Consentimiento
  "consentimiento_actualizado",
] as const;
export type Evento = (typeof EVENTOS)[number];

/** Parámetros permitidos (lista blanca) y su largo máximo. Cualquier otro se descarta. */
export const PARAMETROS = {
  pais: 12, tipo_pagina: 20, ubicacion: 40, origen: 40, ciudad: 60, otra_ciudad: 5, paso_numero: 3, paso_nombre: 30,
  campo: 40, radicado: 24, ultimo_paso: 30, tipo: 20, canal: 20, requisito: 30, marcado: 5, direccion: 12, consentimiento: 24,
  // sede: id de la sede (paysandu, colonia…), nunca texto libre. event_id: el mismo que usa la API de conversiones.
  sede: 30, event_id: 40,
  // Consentimiento por categorías (consentimiento_actualizado).
  analitica: 5, publicidad: 5,
} as const;
export type Parametros = Partial<Record<keyof typeof PARAMETROS, string | number | boolean>>;

/** Tipos de error_envio (respuesta del servidor o de la red al enviar el formulario). */
export type TipoErrorEnvio = "duplicado" | "limite" | "turnstile" | "cerrada" | "servidor" | "red";

/** Segmento de URL → código de país del plan (co, ec, pa, uy). Lo usa el script inicial para saber el país. */
export const PAIS_POR_SEGMENTO: Record<string, string> = Object.fromEntries(PAISES.map((p) => [SEGMENTO_URL[p], CODIGO_MEDICION[p]]));

/**
 * Decisión del aviso por categorías, guardada en este navegador (localStorage) 6 meses: { a: analítica, p: publicidad,
 * t: fecha, v: versión del aviso }. Las necesarias no se guardan: siempre están activas. Con otra versión del aviso
 * (texto o lista de cookies distintos, ver cookies.ts) se vuelve a preguntar.
 */
export const CLAVE_CONSENTIMIENTO = "jc_consentimiento_v2";
export const DIAS_CONSENTIMIENTO = 183;
export type Consentimiento = { analitica: boolean; publicidad: boolean };
/** Evento de ventana para volver a abrir el banner (botón "Preferencias de cookies"). */
export const EVENTO_PREFERENCIAS = "jc:preferencias-cookies";

/** ¿Es un ID de contenedor de GTM válido? Si no, no se carga nada. */
export const esIdGtm = (id: string | undefined): id is string => !!id && /^GTM-[A-Z0-9]{4,12}$/.test(id);

type Ventana = Window & { dataLayer?: unknown[]; __jcMedicion?: boolean };

/** Limpia los parámetros: solo los de la lista blanca, recortados y sin valores vacíos. */
export function limpiar(p: Parametros): Record<string, string | number | boolean> {
  const fuera: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(p)) {
    const max = PARAMETROS[k as keyof typeof PARAMETROS];
    if (!max || v === undefined || v === null || v === "") continue;
    fuera[k] = typeof v === "string" ? v.slice(0, max) : v;
  }
  return fuera;
}

/** Escribe un evento en el dataLayer. Sin GTM configurado (o en el panel) no hace nada. Nunca lanza. */
export function medir(evento: Evento, parametros: Parametros = {}): void {
  try {
    if (typeof window === "undefined") return;
    const w = window as Ventana;
    if (!w.__jcMedicion) return;
    (w.dataLayer ??= []).push({ event: evento, ...limpiar(parametros) });
  } catch {
    /* la medición nunca rompe la página */
  }
}
