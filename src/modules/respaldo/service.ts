// Copia de seguridad de toda la base: volcado → compresión → cifrado → destino externo. La llama la tarea programada
// (/api/cron/respaldo). Cada copia queda registrada; si falla o trae muchas menos inscripciones, se avisa.
import "server-only";
import { avisar } from "@/shared/alertas/avisar";
import { entorno } from "@/shared/config/env";
import { CAIDA_SOSPECHOSA, CARPETA_DIARIAS, CARPETA_FRECUENTES, COL_INSCRIPCIONES, MAX_MINUTOS_SIN_COPIA } from "./config";
import { cifrar, leerClavePublica } from "./cifrado";
import { destino } from "./destino";
import * as repo from "./repository";
import { volcar } from "./volcado";

export type ResultadoRespaldo =
  | { ok: true; nombre: string; bytes: number; documentos: number }
  | { ok: false; motivo: "desactivado" | "en_curso" | "error" };

/** Más que el máximo de la función (60 s): si se corta, la siguiente copia puede correr. */
const BLOQUEO_MS = 5 * 60_000;

/** Resume el error sin datos: los mensajes de Mongo pueden traer valores. */
const resumir = (e: unknown) => {
  const http = (e as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
  return `${e instanceof Error ? e.name : "Error"}${http ? ` (${http})` : ""}`;
};

const diaBogota = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export async function ejecutarRespaldo(ahora = new Date()): Promise<ResultadoRespaldo> {
  const salida = destino();
  const publica = entorno().RESPALDO_CLAVE_PUBLICA;
  if (!salida || !publica) return { ok: false, motivo: "desactivado" };
  const inicio = Date.now();
  let conBloqueo = false;
  try {
    const clave = leerClavePublica(publica);
    if (!(await repo.tomarBloqueo(ahora, BLOQUEO_MS))) return { ok: false, motivo: "en_curso" };
    conBloqueo = true;
    const anterior = await repo.ultimaBuena();

    const { datos, conteos } = volcar(await repo.baseCompleta());
    const archivo = await cifrar(datos, clave);
    const nombre = `${CARPETA_FRECUENTES}/${ahora.toISOString().replace(/[:.]/g, "-")}.jcresp`;
    await salida.guardar(nombre, archivo);
    // La primera del día (hora de Bogotá) se guarda también en la carpeta de conservación larga.
    const dia = `${CARPETA_DIARIAS}/${diaBogota(ahora)}.jcresp`;
    const diaria = (await repo.hayDiaria(dia)) ? undefined : dia;
    if (diaria) await salida.guardar(diaria, archivo);

    await repo.registrar({ en: ahora, ok: true, duracionMs: Date.now() - inicio, nombre, diaria, bytes: archivo.length, conteos });
    const antes = anterior?.conteos?.[COL_INSCRIPCIONES] ?? 0;
    const ahoraHay = conteos[COL_INSCRIPCIONES] ?? 0;
    if (ahoraHay < antes * (1 - CAIDA_SOSPECHOSA)) await avisar("respaldo_sospechoso", `antes ${antes}, ahora ${ahoraHay}`);
    return { ok: true, nombre, bytes: archivo.length, documentos: Object.values(conteos).reduce((a, b) => a + b, 0) };
  } catch (e) {
    const error = resumir(e);
    await avisar("respaldo_fallido", error);
    await repo.registrar({ en: ahora, ok: false, duracionMs: Date.now() - inicio, error }).catch(() => {});
    return { ok: false, motivo: "error" };
  } finally {
    if (conBloqueo) await repo.soltarBloqueo().catch(() => {});
  }
}

/** ¿La última copia buena es reciente? Lo revisa el monitor externo: si la tarea deja de correr, nadie más avisa. */
export async function respaldoAlDia(ahora = Date.now()): Promise<boolean> {
  const u = await repo.ultimaBuena();
  return !!u && ahora - u.en.getTime() <= MAX_MINUTOS_SIN_COPIA * 60_000;
}
