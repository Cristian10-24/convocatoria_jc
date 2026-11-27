// Correo saliente con Amazon SES v2. El resto del código solo ve `Notificador` y `enviar()`; no sabe de AWS.
// - Sin SES_REGION, SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY o CORREO_REMITENTE no se envía nada (implementación nula):
//   nada falla y quien llama recibe { ok: false, desactivado: true }.
// - Las credenciales se pasan al cliente de forma explícita (prefijo SES_ porque Vercel reserva AWS_*); nunca salen
//   de la cadena de credenciales del entorno.
// - El SDK no reintenta (maxAttempts 1): los reintentos con espera los decide quien llama (registro de envíos).
// - En los logs nunca va la clave, el destinatario completo ni el contenido del correo.
import "server-only";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { entorno } from "@/shared/config/env";

export type Correo = {
  para: string;
  asunto: string;
  texto: string;
  html: string;
  /** Etiqueta para SES (métricas por tipo de correo). Solo letras, números, - y _. */
  etiqueta?: string;
};

export type ResultadoEnvio =
  | { ok: true; messageId: string }
  | { ok: false; desactivado: true; error: string }
  | { ok: false; desactivado?: false; error: string };

export interface Notificador {
  /** false si faltan las variables de SES: no se envía nada. */
  readonly activo: boolean;
  enviar(correo: Correo): Promise<ResultadoEnvio>;
}

/** Límite de cada llamada a SES: corto, para no consumir la función si AWS no responde. */
export const TIEMPO_MAXIMO_MS = 8_000;

export const CORREO_DESACTIVADO = "Correo desactivado: faltan las variables SES_* o CORREO_REMITENTE";

const nulo: Notificador = {
  activo: false,
  async enviar() {
    return { ok: false, desactivado: true, error: CORREO_DESACTIVADO };
  },
};

/** Resume un error de AWS sin datos personales: nombre, código HTTP y un mensaje recortado. */
export function resumirError(e: unknown): string {
  if (!(e instanceof Error)) return "Error desconocido";
  const http = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  // SES incluye la dirección rechazada en algunos mensajes (sandbox): se tapa cualquier correo.
  const mensaje = e.message.replace(/[^\s<>"']+@[^\s<>"']+/g, "[correo]").slice(0, 160);
  return `${e.name}${http ? ` (${http})` : ""}: ${mensaje}`;
}

/** Oculta casi todo el correo para los logs: "ma***@gmail.com". */
export const correoParaLog = (c: string) => c.replace(/^(.{0,2})[^@]*@/, "$1***@");

type ConfigSes = { region: string; accessKeyId: string; secretAccessKey: string; remitente: string; responderA?: string };

function ses(cfg: ConfigSes): Notificador {
  const cliente = new SESv2Client({
    region: cfg.region,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    maxAttempts: 1,
    requestHandler: { connectionTimeout: 3_000, requestTimeout: TIEMPO_MAXIMO_MS },
  });
  return {
    activo: true,
    async enviar(c) {
      try {
        const r = await cliente.send(
          new SendEmailCommand({
            FromEmailAddress: cfg.remitente,
            Destination: { ToAddresses: [c.para] },
            ...(cfg.responderA ? { ReplyToAddresses: [cfg.responderA] } : {}),
            Content: {
              Simple: {
                Subject: { Data: c.asunto, Charset: "UTF-8" },
                Body: { Text: { Data: c.texto, Charset: "UTF-8" }, Html: { Data: c.html, Charset: "UTF-8" } },
              },
            },
            ...(c.etiqueta ? { EmailTags: [{ Name: "tipo", Value: c.etiqueta }] } : {}),
          }),
          { abortSignal: AbortSignal.timeout(TIEMPO_MAXIMO_MS + 1_000) },
        );
        return { ok: true, messageId: r.MessageId ?? "sin-id" };
      } catch (e) {
        const error = resumirError(e);
        console.error(`[correo] SES no envió a ${correoParaLog(c.para)}: ${error}`);
        return { ok: false, error };
      }
    },
  };
}

let reemplazo: Notificador | undefined;
let cache: { clave: string; n: Notificador } | undefined;

export function notificador(): Notificador {
  if (reemplazo) return reemplazo;
  const { SES_REGION, SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY, CORREO_REMITENTE, CORREO_RESPONDER_A } = entorno();
  if (!SES_REGION || !SES_ACCESS_KEY_ID || !SES_SECRET_ACCESS_KEY || !CORREO_REMITENTE) return nulo;
  // Un cliente por proceso (reutiliza conexiones); se rehace si cambian las variables (pruebas).
  const clave = [SES_REGION, SES_ACCESS_KEY_ID, CORREO_REMITENTE, CORREO_RESPONDER_A].join("|");
  if (cache?.clave !== clave) {
    cache = { clave, n: ses({ region: SES_REGION, accessKeyId: SES_ACCESS_KEY_ID, secretAccessKey: SES_SECRET_ACCESS_KEY, remitente: CORREO_REMITENTE, responderA: CORREO_RESPONDER_A }) };
  }
  return cache.n;
}

/** Solo para pruebas: reemplaza el envío real (SES simulado). `undefined` vuelve al real. */
export function usarNotificador(n: Notificador | undefined): void {
  reemplazo = n;
}
