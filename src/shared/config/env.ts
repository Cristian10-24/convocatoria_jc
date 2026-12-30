// Variables de entorno del servidor, validadas con zod.
// Se leen de forma perezosa (al usarlas), para que `next build` funcione aunque falten las de MongoDB o sesión:
// las páginas públicas son estáticas y no las necesitan. Cada getter falla con un mensaje claro si falta algo.
import "server-only";
import { z } from "zod";

const texto = z.string().trim();
const opcional = texto.optional().transform((v) => (v ? v : undefined));
const entero = (porDefecto: number) =>
  z.preprocess((v) => (v === undefined || v === "" ? porDefecto : Number(v)), z.number().int().positive());

const Esquema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  MONGODB_URI: opcional,
  MONGODB_DB: texto.default("convocatoria_jc"),
  MONGODB_MAX_POOL: entero(10),
  APP_URL: opcional,
  CONVOCATORIA_ID: texto.regex(/^[a-z0-9-]{3,40}$/).default("jc-2027"),
  SESSION_SECRET: opcional,
  IP_HASH_SALT: opcional,
  RATE_LIMIT_INSCRIPCION: entero(60),
  RATE_LIMIT_LOGIN: entero(10),
  TURNSTILE_SECRET_KEY: opcional,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: opcional,
  // Google Tag Manager (GTM-XXXXXXX). Sin ella no se carga nada de medición ni el banner de cookies.
  // Se lee en el build (páginas estáticas): cambiarla exige volver a desplegar.
  NEXT_PUBLIC_GTM_ID: opcional,
  // API de conversiones de Meta (servidor). Sin el token no se envía nada. Secreto.
  META_CAPI_TOKEN: opcional,
  // Pixel de destino (por defecto el de la convocatoria) y código de "Probar eventos" (solo para pruebas).
  META_PIXEL_ID: opcional,
  META_TEST_EVENT_CODE: opcional,
  // Correo saliente (Amazon SES v2). Sin las tres SES_* y CORREO_REMITENTE no se envía nada.
  // Prefijo SES_ porque Vercel reserva los nombres AWS_*.
  SES_REGION: opcional,
  SES_ACCESS_KEY_ID: opcional,
  SES_SECRET_ACCESS_KEY: opcional,
  CORREO_REMITENTE: opcional,
  CORREO_RESPONDER_A: opcional,
  // Correos del equipo técnico que reciben las alertas, separados por comas (máximo 5).
  ALERTAS_CORREO: opcional,
  // Secreto de las tareas programadas (Vercel lo manda en Authorization). Sin él, ninguna corre.
  CRON_SECRET: opcional,
  // Clave que cifra los accesos a la prueba de la fase 2 (32 bytes en base64). Sin ella no se pueden cargar ni ver.
  ACCESOS_CLAVE: opcional,
  // Contratos (ZapSign), solo para leer. Sin el token no se sabe quién ha firmado. «pruebas» usa el ambiente de pruebas de ZapSign.
  ZAPSIGN_TOKEN: opcional,
  ZAPSIGN_ENTORNO: z.preprocess((v) => v || undefined, z.enum(["pruebas", "produccion"]).default("pruebas")),
  // Copias de seguridad: destino (Google Drive o Amazon S3) y clave PÚBLICA de cifrado (npm run respaldo:claves).
  // Sin la clave pública y un destino completo no hay copias.
  RESPALDO_DRIVE_CUENTA: opcional,
  RESPALDO_DRIVE_CARPETA: opcional,
  RESPALDO_S3_REGION: opcional,
  RESPALDO_S3_BUCKET: opcional,
  RESPALDO_S3_ACCESS_KEY_ID: opcional,
  RESPALDO_S3_SECRET_ACCESS_KEY: opcional,
  RESPALDO_CLAVE_PUBLICA: opcional,
});
export type Entorno = z.infer<typeof Esquema>;

let cache: Entorno | undefined;

/** Entorno validado. Se recalcula si cambias `process.env` y llamas a `reiniciarEntorno()` (pruebas). */
export function entorno(): Entorno {
  if (cache) return cache;
  const r = Esquema.safeParse(process.env);
  if (!r.success) {
    const detalle = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`[env] Variables de entorno inválidas: ${detalle}`);
  }
  cache = r.data;
  return cache;
}

/** Solo para pruebas: vuelve a leer `process.env`. */
export function reiniciarEntorno(): void {
  cache = undefined;
}

export const esProduccion = (): boolean => entorno().NODE_ENV === "production";

/** Lanza un error claro si falta una variable obligatoria para esta operación. */
export function requerida<K extends keyof Entorno>(clave: K): NonNullable<Entorno[K]> {
  const valor = entorno()[clave];
  if (valor === undefined || valor === null || valor === "") throw new Error(`[env] Falta la variable de entorno ${String(clave)}`);
  return valor as NonNullable<Entorno[K]>;
}

/** Secreto de sesión: obligatorio y de al menos 32 caracteres. */
export function secretoSesion(): string {
  const s = requerida("SESSION_SECRET");
  if (s.length < 32) throw new Error("[env] SESSION_SECRET debe tener al menos 32 caracteres");
  return s;
}
