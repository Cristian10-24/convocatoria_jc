// Revisión de salud para un monitor externo: ¿la app puede recibir inscripciones ahora? Hace una escritura mínima,
// porque una base llena o en solo lectura responde a las consultas pero no guarda. El resultado se reutiliza unos
// segundos: aunque alguien llame mucho a la ruta, la base recibe pocas revisiones.
import "server-only";
import { entorno, esProduccion } from "@/shared/config/env";
import { getDb } from "@/shared/db/mongo";

const VIGENCIA_MS = 10_000;
const ESPERA_MS = 5_000;
let ultima: { en: number; ok: Promise<boolean> } | undefined;
/** Solo para pruebas. */
export const olvidarSalud = () => { ultima = undefined; };

async function comprobar(ahora: number): Promise<boolean> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const e = entorno();
    if (esProduccion() && (!e.TURNSTILE_SECRET_KEY || !e.IP_HASH_SALT || !e.SESSION_SECRET)) throw new Error("faltan_variables");
    const limite = new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error("tiempo_agotado")), ESPERA_MS); });
    const escribir = getDb().then((db) => db.collection<{ _id: string; en: Date }>("salud").updateOne({ _id: "latido" }, { $set: { en: new Date(ahora) } }, { upsert: true }));
    await Promise.race([escribir, limite]);
    return true;
  } catch (e) {
    console.error("[salud] Revisión fallida:", e instanceof Error ? e.message.slice(0, 80) : "error");
    return false;
  } finally {
    clearTimeout(reloj);
  }
}

export function appSana(ahora = Date.now()): Promise<boolean> {
  if (!ultima || ahora - ultima.en > VIGENCIA_MS) ultima = { en: ahora, ok: comprobar(ahora) };
  return ultima.ok;
}
