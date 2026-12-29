// Copia de seguridad de toda la base: volcado → compresión → cifrado → destino externo. La llama la tarea programada
// (/api/cron/respaldo). Cada copia queda registrada; si falla o trae muchas menos inscripciones, se avisa.
import "server-only";
import { avisar } from "@/shared/alertas/avisar";
import { entorno } from "@/shared/config/env";
import { CAIDA_SOSPECHOSA, COL_INSCRIPCIONES, MAX_MINUTOS_SIN_COPIA, nombreDiaria, nombreFrecuente } from "./config";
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

export async function ejecutarRespaldo(ahora = new Date()): Promise<ResultadoRespaldo> {
  const publica = entorno().RESPALDO_CLAVE_PUBLICA;
  const inicio = Date.now();
  let conBloqueo = false;
  try {
    const salida = destino();
    if (!salida || !publica) return { ok: false, motivo: "desactivado" };
    const clave = leerClavePublica(publica);
    if (!(await repo.tomarBloqueo(ahora, BLOQUEO_MS))) return { ok: false, motivo: "en_curso" };
    conBloqueo = true;
    const anterior = await repo.ultimaBuena();

    const { datos, conteos } = volcar(await repo.baseCompleta());
    const archivo = await cifrar(datos, clave);
    const nombre = nombreFrecuente(ahora);
    await salida.guardar(nombre, archivo);
    const dia = nombreDiaria(ahora);
    const diaria = (await repo.hayDiaria(dia)) ? undefined : dia;
    if (diaria) await salida.guardar(diaria, archivo);

    await repo.registrar({ en: ahora, ok: true, duracionMs: Date.now() - inicio, nombre, diaria, bytes: archivo.length, conteos });
    const antes = anterior?.conteos?.[COL_INSCRIPCIONES] ?? 0;
    const ahoraHay = conteos[COL_INSCRIPCIONES] ?? 0;
    // Con muchas menos inscripciones no se retira nada: las copias viejas pueden ser las buenas.
    if (ahoraHay < antes * (1 - CAIDA_SOSPECHOSA)) await avisar("respaldo_sospechoso", `antes ${antes}, ahora ${ahoraHay}`);
    // La copia ya quedó: si falla la limpieza, se intenta en la siguiente.
    else await salida.limpiar?.(ahora).catch((e) => console.error("[respaldo] No se retiraron copias vencidas:", resumir(e)));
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
