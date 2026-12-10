// API de conversiones de Meta (servidor). Envía CompleteRegistration cuando se guarda una inscripción, con el mismo
// event_id que el Pixel del navegador para que Meta los deduplique.
// - Sin META_CAPI_TOKEN no hace nada (en silencio).
// - Solo se envía si la persona aceptó las cookies (sin consentimiento tampoco se activa el Pixel).
// - Nunca lleva nombre, correo, teléfono, documento ni respuestas: solo IP, navegador, _fbp/_fbc, país y sede.
// - Nunca lanza ni bloquea: la ruta lo llama después de responder (enSegundoPlano). Timeout corto.
// - Con META_TEST_EVENT_CODE los eventos van al modo "Probar eventos" de Meta (no cuentan para la pauta).
import "server-only";
import { entorno } from "@/shared/config/env";

/** Versión de la Graph API (Meta la retira a los ~2 años: revisar al menos una vez al año). */
export const VERSION_GRAPH = "v27.0";
/** Pixel de la convocatoria (el mismo del contenedor de GTM). META_PIXEL_ID lo reemplaza. */
export const PIXEL_POR_DEFECTO = "1363693481295330";
const TIEMPO_MS = 5_000;

export type Conversion = {
  evento: "CompleteRegistration";
  /** Igual al eventID del Pixel (la clave de idempotencia del envío: un UUID al azar). */
  eventId: string;
  /** Página donde ocurrió, sin consulta (sin UTM ni datos). */
  url: string;
  ip?: string;
  userAgent?: string;
  /** Cookies de Meta del navegador (_fbp, _fbc). Si no hay _fbc, se arma con el fbclid. */
  fbp?: string;
  fbc?: string;
  fbclid?: string;
  pais: string;
  sede?: string;
  ahora?: Date;
};

export type ResultadoConversion = { ok: true } | { ok: false; motivo: "desactivada" | "sin_datos" | "error"; detalle?: string };

export const conversionesActivas = (): boolean => !!entorno().META_CAPI_TOKEN;

const FBP = /^fb\.\d\.\d{10,13}\.\d{1,30}$/;
const FBC = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]{1,450}$/;
const IP = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{2,45})$/;

/** Arma el evento tal como lo pide Meta. Exportado para las pruebas. */
export function cuerpoConversion(c: Conversion) {
  const ahora = c.ahora ?? new Date();
  const fbc = c.fbc && FBC.test(c.fbc) ? c.fbc : c.fbclid && /^[A-Za-z0-9_-]{1,450}$/.test(c.fbclid) ? `fb.1.${ahora.getTime()}.${c.fbclid}` : undefined;
  const user_data: Record<string, string> = {};
  if (c.ip && IP.test(c.ip)) user_data.client_ip_address = c.ip;
  if (c.userAgent) user_data.client_user_agent = c.userAgent.slice(0, 400);
  if (c.fbp && FBP.test(c.fbp)) user_data.fbp = c.fbp;
  if (fbc) user_data.fbc = fbc;
  const custom_data: Record<string, string> = { pais: c.pais };
  if (c.sede) custom_data.sede = c.sede;
  return {
    event_name: c.evento,
    event_time: Math.floor(ahora.getTime() / 1000),
    event_id: c.eventId,
    action_source: "website",
    event_source_url: c.url.split("?")[0]!.split("#")[0]!,
    user_data,
    custom_data,
  };
}

/** Envía el evento. Nunca lanza. */
export async function enviarConversion(c: Conversion): Promise<ResultadoConversion> {
  const { META_CAPI_TOKEN, META_PIXEL_ID, META_TEST_EVENT_CODE } = entorno();
  if (!META_CAPI_TOKEN) return { ok: false, motivo: "desactivada" };
  const evento = cuerpoConversion(c);
  // Meta exige el navegador para eventos de sitio web: sin él, el evento no sirve.
  if (!evento.user_data.client_user_agent) return { ok: false, motivo: "sin_datos" };
  const pixel = META_PIXEL_ID ?? PIXEL_POR_DEFECTO;
  try {
    const r = await fetch(`https://graph.facebook.com/${VERSION_GRAPH}/${encodeURIComponent(pixel)}/events?access_token=${encodeURIComponent(META_CAPI_TOKEN)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [evento], ...(META_TEST_EVENT_CODE ? { test_event_code: META_TEST_EVENT_CODE } : {}) }),
      signal: AbortSignal.timeout(TIEMPO_MS),
    });
    if (r.ok) return { ok: true };
    // Solo el código y el tipo de error de Meta: nunca el token ni el evento.
    const cuerpo = (await r.json().catch(() => ({}))) as { error?: { type?: string; code?: number } };
    const detalle = `${r.status} ${cuerpo.error?.type ?? ""} ${cuerpo.error?.code ?? ""}`.trim();
    console.error(`[meta] La API de conversiones respondió ${detalle}`);
    return { ok: false, motivo: "error", detalle };
  } catch (e) {
    const detalle = e instanceof Error ? e.name : "error";
    console.error(`[meta] No se pudo enviar a la API de conversiones: ${detalle}`);
    return { ok: false, motivo: "error", detalle };
  }
}
