// Códigos de seis cifras de una app de autenticación (TOTP, RFC 6238: SHA-1, 30 segundos, 6 cifras, lo que usan todas
// las apps) y cifrado de la clave que los genera. Sin base de datos: las reglas de uso están en service.ts.
import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { secretoSesion } from "@/shared/config/env";

export const PERIODO_MS = 30_000;
const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function aBase32(b: Buffer): string {
  let bits = "";
  for (const x of b) bits += x.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((g) => ALFABETO[parseInt(g.padEnd(5, "0"), 2)]).join("");
}

/** Clave nueva: 20 bytes, el largo que recomienda el RFC 4226. */
export const nuevaClave = (): Buffer => randomBytes(20);

/** El código que corresponde a un paso (número de periodos de 30 segundos desde 1970). */
export function codigoDe(clave: Buffer, paso: number): string {
  const cuenta = Buffer.alloc(8);
  cuenta.writeBigUInt64BE(BigInt(paso));
  const h = createHmac("sha1", clave).update(cuenta).digest();
  const n = h.readUInt32BE(h[19]! & 0xf) & 0x7fffffff;
  return String(n % 1_000_000).padStart(6, "0");
}

export const pasoDe = (ahora: number): number => Math.floor(ahora / PERIODO_MS);

/** El paso cuyo código coincide, o null. Acepta el anterior y el siguiente: el reloj del celular puede ir corrido. */
export function pasoQueCoincide(clave: Buffer, codigo: string, ahora: number): number | null {
  const recibido = Buffer.from(codigo);
  let encontrado: number | null = null;
  for (const paso of [-1, 0, 1].map((d) => pasoDe(ahora) + d)) {
    const esperado = Buffer.from(codigoDe(clave, paso));
    if (esperado.length === recibido.length && timingSafeEqual(esperado, recibido)) encontrado = paso;
  }
  return encontrado;
}

/** Dirección que lee la app al escanear el código QR. */
export function uriApp(clave: Buffer, cuenta: string): string {
  const emisor = "Jóvenes creaTIvos";
  return `otpauth://totp/${encodeURIComponent(`${emisor}:${cuenta}`)}?secret=${aBase32(clave)}&issuer=${encodeURIComponent(emisor)}`;
}

// ---------- Cifrado ----------
// La llave sale de SESSION_SECRET, que siempre existe. Si se cambia, las claves guardadas no se pueden leer: cada persona
// entra con un código de recuperación y lo activa otra vez. Cada texto queda atado a su usuario.

const llave = (): Buffer => Buffer.from(hkdfSync("sha256", secretoSesion(), "", "jc-segundo-paso.v1", 32));

export function cifrarClave(clave: Buffer, usuarioId: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", llave(), iv).setAAD(Buffer.from(usuarioId));
  const datos = Buffer.concat([c.update(clave), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), datos.toString("base64url")].join(".");
}

/** null si no se puede leer (cambió SESSION_SECRET o alguien alteró el dato): nunca se toma como código correcto. */
export function descifrarClave(texto: string, usuarioId: string): Buffer | null {
  try {
    const [v, iv, etiqueta, datos] = texto.split(".");
    if (v !== "v1" || !iv || !etiqueta || !datos) return null;
    const d = createDecipheriv("aes-256-gcm", llave(), Buffer.from(iv, "base64url"), { authTagLength: 16 }).setAAD(Buffer.from(usuarioId));
    d.setAuthTag(Buffer.from(etiqueta, "base64url"));
    return Buffer.concat([d.update(Buffer.from(datos, "base64url")), d.final()]);
  } catch {
    return null;
  }
}

// ---------- Códigos de recuperación ----------

export const CANTIDAD_RECUPERACION = 10;
// Sin 0/O ni 1/I/L: se copian a mano.
const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Doce letras y números en tres grupos: XXXX-XXXX-XXXX (unos 59 bits). */
export const nuevosCodigos = (): string[] =>
  Array.from({ length: CANTIDAD_RECUPERACION }, () =>
    Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join("")).join("-"));

export const normalizarCodigo = (s: string): string => s.toUpperCase().replace(/[\s-]/g, "");

/** Lo que se guarda de un código de recuperación: nunca el código. */
export const huellaCodigo = (codigo: string, usuarioId: string): string =>
  createHash("sha256").update(`${usuarioId}:${normalizarCodigo(codigo)}`).digest("base64url");
