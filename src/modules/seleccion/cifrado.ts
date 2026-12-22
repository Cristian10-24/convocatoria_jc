// Cifrado de los accesos a la prueba (AES-256-GCM con ACCESOS_CLAVE). Cada texto queda atado a su inscripción: copiado a
// otra persona en la base, no se puede abrir. Formato: v1.<clave usada>.<iv>.<etiqueta>.<datos>
import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { entorno } from "@/shared/config/env";

export type Credenciales = { usuario: string; clave: string; enlace: string };

function claveSecreta(): Buffer {
  const clave = Buffer.from(entorno().ACCESOS_CLAVE ?? "", "base64");
  if (clave.length !== 32) throw new Error("[env] ACCESOS_CLAVE debe tener 32 bytes en base64");
  return clave;
}
/** ¿Está configurada y es válida? La pantalla avisa antes de que alguien prepare un archivo. */
export function hayClave(): boolean {
  try { claveSecreta(); return true; } catch { return false; }
}
const huellaClave = (k: Buffer) => createHash("sha256").update(k).digest("hex").slice(0, 8);

export function cifrarAcceso(c: Credenciales, atadura: string): string {
  const clave = claveSecreta();
  const iv = randomBytes(12);
  const cifrador = createCipheriv("aes-256-gcm", clave, iv).setAAD(Buffer.from(atadura));
  const datos = Buffer.concat([cifrador.update(JSON.stringify([c.usuario, c.clave, c.enlace]), "utf8"), cifrador.final()]);
  return ["v1", huellaClave(clave), ...[iv, cifrador.getAuthTag(), datos].map((b) => b.toString("base64url"))].join(".");
}

/** Lanza si la clave cambió, si el texto se alteró o si es de otra inscripción. El error no incluye el contenido. */
export function descifrarAcceso(texto: string, atadura: string): Credenciales {
  const clave = claveSecreta();
  const [version, huella, iv, etiqueta, datos] = texto.split(".");
  if (version !== "v1" || !iv || !etiqueta || !datos) throw new Error("Acceso con un formato desconocido");
  if (huella !== huellaClave(clave)) throw new Error("El acceso se cifró con otra ACCESOS_CLAVE");
  const d = createDecipheriv("aes-256-gcm", clave, Buffer.from(iv, "base64url"), { authTagLength: 16 }).setAAD(Buffer.from(atadura));
  d.setAuthTag(Buffer.from(etiqueta, "base64url"));
  const [usuario, contrasena, enlace] = JSON.parse(Buffer.concat([d.update(Buffer.from(datos, "base64url")), d.final()]).toString("utf8")) as [string, string, string];
  return { usuario, clave: contrasena, enlace };
}

export const normalizarUsuario = (u: string): string => u.normalize("NFC").trim().toLowerCase();
/** Permite saber si un usuario ya es de otra persona sin guardar el usuario a la vista. */
export const huellaUsuario = (u: string): string => createHmac("sha256", claveSecreta()).update(`usuario:${normalizarUsuario(u)}`).digest("base64url");
