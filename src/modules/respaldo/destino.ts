// Dónde se guardan las copias: Google Drive (ver drive.ts) o Amazon S3. Si están los dos configurados, manda Drive.
// En S3, el usuario de AWS de la app solo puede ESCRIBIR (s3:PutObject): ni leer ni borrar copias. Las viejas las borra la
// regla de ciclo de vida del bucket.
import "server-only";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { entorno } from "@/shared/config/env";
import { destinoDrive } from "./drive";

export interface Destino {
  guardar(nombre: string, contenido: Buffer): Promise<void>;
  /** Retira las copias vencidas, donde el destino no lo hace solo. */
  limpiar?(ahora: Date): Promise<void>;
}

let reemplazo: Destino | undefined;
/** Solo para pruebas. */
export function usarDestino(d: Destino | undefined): void {
  reemplazo = d;
}

/** null si faltan variables: las copias quedan desactivadas. */
export function destino(): Destino | null {
  if (reemplazo) return reemplazo;
  const { RESPALDO_DRIVE_CUENTA, RESPALDO_DRIVE_CARPETA } = entorno();
  if (RESPALDO_DRIVE_CUENTA && RESPALDO_DRIVE_CARPETA) return destinoDrive(RESPALDO_DRIVE_CUENTA, RESPALDO_DRIVE_CARPETA);
  const { RESPALDO_S3_REGION, RESPALDO_S3_BUCKET, RESPALDO_S3_ACCESS_KEY_ID, RESPALDO_S3_SECRET_ACCESS_KEY } = entorno();
  if (!RESPALDO_S3_REGION || !RESPALDO_S3_BUCKET || !RESPALDO_S3_ACCESS_KEY_ID || !RESPALDO_S3_SECRET_ACCESS_KEY) return null;
  const s3 = new S3Client({
    region: RESPALDO_S3_REGION,
    credentials: { accessKeyId: RESPALDO_S3_ACCESS_KEY_ID, secretAccessKey: RESPALDO_S3_SECRET_ACCESS_KEY },
    maxAttempts: 3,
    requestHandler: { connectionTimeout: 5_000, requestTimeout: 30_000 },
  });
  return {
    async guardar(nombre, contenido) {
      await s3.send(new PutObjectCommand({ Bucket: RESPALDO_S3_BUCKET, Key: nombre, Body: contenido, ContentLength: contenido.length, ContentType: "application/octet-stream", ServerSideEncryption: "AES256" }));
    },
  };
}
