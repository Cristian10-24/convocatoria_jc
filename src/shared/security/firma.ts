// Enlaces firmados (HMAC-SHA256 con SESSION_SECRET): llevan un identificador, un propósito y un vencimiento. Sin la
// firma, conocer el identificador no sirve de nada. Formato: base64url(JSON).base64url(firma).
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { secretoSesion } from "@/shared/config/env";

type Carga = { i: string; p: string; e: number };

const firma = (datos: string) => createHmac("sha256", secretoSesion()).update(datos).digest("base64url");

/** Token para `id` con un propósito ("retomar", "baja"…) que vence en `dias`. */
export function firmarEnlace(id: string, proposito: string, dias: number, ahora = Date.now()): string {
  const datos = Buffer.from(JSON.stringify({ i: id, p: proposito, e: ahora + dias * 86_400_000 } satisfies Carga)).toString("base64url");
  return `${datos}.${firma(datos)}`;
}

/** El id si el token es válido, del propósito pedido y no venció; si no, null. Nunca lanza. */
export function verificarEnlace(token: string, proposito: string, ahora = Date.now()): string | null {
  try {
    if (typeof token !== "string" || token.length > 400) return null;
    const [datos, f] = token.split(".");
    if (!datos || !f) return null;
    const esperada = Buffer.from(firma(datos));
    const recibida = Buffer.from(f);
    if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
    const c = JSON.parse(Buffer.from(datos, "base64url").toString("utf8")) as Partial<Carga>;
    if (c.p !== proposito || typeof c.i !== "string" || typeof c.e !== "number" || c.e < ahora) return null;
    return c.i;
  } catch {
    return null;
  }
}
