// Prórroga del cierre: quien empezó su formulario antes del cierre puede enviarlo durante unas horas más.
// La prueba de cuándo empezó la da siempre el servidor, nunca la hora del navegador (`iniciadoEn` se puede cambiar):
//   1. el pase firmado que recibe el formulario al abrirse mientras la convocatoria está abierta;
//   2. el borrador guardado con ese correo (fecha de creación en la base);
//   3. la sesión de seguimiento, si completó al menos un paso (fecha de creación en la base).
// Un pase no da ningún otro derecho: el envío pasa por las mismas validaciones, Turnstile y control de duplicados.
import "server-only";
import { plazoConvocatoria } from "@/shared/config/convocatoria";
import { configVigente } from "@/shared/convocatoria/almacen";
import { entorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { firmarEnlace, verificarEnlace } from "@/shared/security/firma";
import { normalizarCorreo } from "@/shared/validation/correo";
import { creadoEnDeCorreo } from "./borradores/repository";
import type { RespuestaPlazo } from "./api";
import { inicioDeSesion } from "./seguimiento/repository";

const PROPOSITO = "inicio";
/** Cubre una convocatoria completa; el avance del dispositivo dura menos. */
const DIAS_PASE = 180;

/** Pase con la hora en que empezó, atado a la convocatoria y al país. */
export function firmarPase(pais: PaisSlug, inicio: number, ahora = Date.now()): string {
  return firmarEnlace(`${entorno().CONVOCATORIA_ID}|${pais}|${inicio}`, PROPOSITO, DIAS_PASE, ahora);
}

/** Hora de inicio (ms) de un pase válido para ese país y esta convocatoria, o null. */
export function inicioDePase(pase: string | undefined, pais: PaisSlug, ahora = Date.now()): number | null {
  const [convocatoria, p, inicio] = (pase ? (verificarEnlace(pase, PROPOSITO, ahora) ?? "") : "").split("|");
  if (convocatoria !== entorno().CONVOCATORIA_ID || p !== pais) return null;
  const ms = Number(inicio);
  return Number.isSafeInteger(ms) && ms > 0 ? ms : null;
}

export type PruebaInicio = "pase" | "borrador" | "sesion";
type Senales = { pase?: string; sesion?: string; correo?: unknown };

/** ¿Con qué se comprueba que empezó antes del cierre? null = no se puede comprobar. */
export async function pruebaDeInicio(pais: PaisSlug, s: Senales, cierraEn: number, ahora = Date.now()): Promise<PruebaInicio | null> {
  const inicio = inicioDePase(s.pase, pais, ahora);
  if (inicio !== null && inicio < cierraEn) return "pase";
  const convocatoria = entorno().CONVOCATORIA_ID;
  if (typeof s.correo === "string" && s.correo.length <= 120) {
    const creado = await creadoEnDeCorreo({ convocatoria, pais, correo: normalizarCorreo(s.correo) });
    if (creado && creado.getTime() < cierraEn) return "borrador";
  }
  if (s.sesion) {
    const creada = await inicioDeSesion(s.sesion, { convocatoria, pais });
    if (creada && creada.getTime() < cierraEn) return "sesion";
  }
  return null;
}

/**
 * Lo que consulta el formulario al abrirse. Con la convocatoria abierta entrega un pase (o conserva el que ya tenía);
 * en la prórroga dice si esta persona todavía puede enviar y hasta cuándo.
 */
export async function consultarPlazo(pais: PaisSlug, s: Pick<Senales, "pase" | "sesion">, ahora = Date.now()): Promise<RespuestaPlazo> {
  const { fase, cierraEn, prorrogaHasta } = plazoConvocatoria(pais, { entorno: await configVigente(), ahora });
  if (fase === "abierta") return { fase, pase: inicioDePase(s.pase, pais, ahora) !== null ? s.pase! : firmarPase(pais, ahora, ahora) };
  if (fase === "prorroga" && cierraEn && prorrogaHasta && (await pruebaDeInicio(pais, s, cierraEn, ahora))) {
    return { fase, hasta: new Date(prorrogaHasta).toISOString() };
  }
  return { fase: fase === "prorroga" ? "cerrada" : fase };
}
