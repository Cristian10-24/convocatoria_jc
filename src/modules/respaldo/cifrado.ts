// Formato de las copias. La app solo tiene la clave PÚBLICA: puede crear copias, pero no abrirlas. La privada la
// guardan dos personas fuera del sistema. Si alguien roba el destino o las variables de Vercel, no lee las copias.
//
// Archivo: "JCRESP1\n" · largo del encabezado (uint32) · encabezado JSON { v, clave, iv } · datos · etiqueta GCM (16).
// Cada copia usa su propia clave AES-256-GCM, cifrada con RSA-OAEP (SHA-256). El encabezado va autenticado (AAD).
import "server-only";
import { constants, createCipheriv, createDecipheriv, createPublicKey, privateDecrypt, publicEncrypt, randomBytes, type KeyObject } from "node:crypto";

const MARCA = Buffer.from("JCRESP1\n");
const LARGO_ETIQUETA = 16;
const RSA = { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" } as const;

/** Clave pública desde la variable de entorno (SPKI en base64, una sola línea). */
export function leerClavePublica(base64: string): KeyObject {
  const clave = createPublicKey({ key: Buffer.from(base64, "base64"), format: "der", type: "spki" });
  if (clave.asymmetricKeyType !== "rsa" || (clave.asymmetricKeyDetails?.modulusLength ?? 0) < 3072) throw new Error("RESPALDO_CLAVE_PUBLICA debe ser RSA de 3072 bits o más");
  return clave;
}

export async function cifrar(datos: AsyncIterable<Buffer>, publica: KeyObject): Promise<Buffer> {
  const clave = randomBytes(32);
  const iv = randomBytes(12);
  const encabezado = Buffer.from(JSON.stringify({ v: 1, clave: publicEncrypt({ key: publica, ...RSA }, clave).toString("base64"), iv: iv.toString("base64") }));
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(encabezado.length);
  const c = createCipheriv("aes-256-gcm", clave, iv).setAAD(encabezado);
  const partes = [MARCA, largo, encabezado];
  for await (const trozo of datos) partes.push(c.update(trozo));
  partes.push(c.final(), c.getAuthTag());
  return Buffer.concat(partes);
}

/** Devuelve los datos solo si el archivo está completo y sin alterar; si no, lanza. */
export function descifrar(archivo: Buffer, privada: KeyObject): Buffer {
  if (!archivo.subarray(0, MARCA.length).equals(MARCA)) throw new Error("El archivo no es una copia de la convocatoria");
  const desde = MARCA.length + 4;
  const fin = desde + archivo.readUInt32BE(MARCA.length);
  if (fin + LARGO_ETIQUETA > archivo.length) throw new Error("La copia está incompleta");
  const encabezado = archivo.subarray(desde, fin);
  const h = JSON.parse(encabezado.toString("utf8")) as { v: number; clave: string; iv: string };
  if (h.v !== 1) throw new Error(`Versión de copia desconocida: ${h.v}`);
  const clave = privateDecrypt({ key: privada, ...RSA }, Buffer.from(h.clave, "base64"));
  const d = createDecipheriv("aes-256-gcm", clave, Buffer.from(h.iv, "base64")).setAAD(encabezado);
  d.setAuthTag(archivo.subarray(archivo.length - LARGO_ETIQUETA));
  return Buffer.concat([d.update(archivo.subarray(fin, archivo.length - LARGO_ETIQUETA)), d.final()]);
}
