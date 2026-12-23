// Envío de los accesos por correo. Cada persona recibe su propio mensaje, aunque comparta el buzón con otra.
// - El panel envía por tandas: cada petición dura menos de un minuto y el navegador pide la siguiente. Si se interrumpe, se
//   vuelve a pulsar y sigue con quienes faltan.
// - Un registro por persona, tomado antes de enviar: dos personas del equipo a la vez no duplican correos.
// - Si varios envíos seguidos fallan, el problema es del servicio: se detiene en vez de marcar a todo el mundo como fallido.
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { ObjectId } from "mongodb";
import { urlSitio } from "@/shared/config/sitio";
import { notificador, type Correo, type ResultadoEnvio } from "@/shared/notificaciones/notificador";
import { firmarEnlace } from "@/shared/security/firma";
import { gente, abrirAcceso } from "../accesos/service";
import { leerImportaciones, vigentes } from "../accesos/repository";
import { hayClave } from "../cifrado";
import { estaEnFase } from "../participantes";
import type { Actor, Alcance, Persona, Personas } from "../tipos";
import { HORAS_ENLACE, leerPreguntas, PAGINA_FASE2, type Dias, type EstadoCorreo, type Impedimento } from "./config";
import { correoAcceso } from "./correos";
import { diasFase2, momentoActual } from "./momento";
import { cerrarCorreo, leerCorreos, tomarCorreo, type CorreoAcceso } from "./repository";

/** Por debajo del límite inicial de Amazon SES fuera de pruebas (14 por segundo), para no chocar con otros correos. */
const PAUSA_MS = 100;
const A_LA_VEZ = 10;
/** La función dura máximo 60 s y cada envío, hasta 18 s con su reintento. */
const MAX_TANDA_MS = 35_000;
const FALLOS_SEGUIDOS = 10;
const PLAZO_MS = 60_000;
const ESPERA_REINTENTO_MS = 1_500;

let esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const esperaReal = esperar;
/** Solo para pruebas. */
export function usarEsperaEnvio(f?: (ms: number) => Promise<void>): void { esperar = f ?? esperaReal; }

// ---------- Enlace a la página ----------

export const PROPOSITO = "fase2";
/** Ata el enlace a la dirección: si se corrige el correo, los enlaces que salieron al buzón anterior dejan de servir. */
export const huellaCorreo = (correo: string): string => createHash("sha256").update(correo.toLowerCase()).digest("base64url").slice(0, 16);
export const firmarPagina = (p: Pick<Persona, "id" | "correo">, ahora: number): string => firmarEnlace(JSON.stringify([p.id, huellaCorreo(p.correo)]), PROPOSITO, HORAS_ENLACE / 24, ahora);
/** El permiso va después de «#»: esa parte de la dirección no llega a los registros del servidor. */
export const enlacePagina = (p: Pick<Persona, "id" | "correo">, ahora: number): string => `${urlSitio()}${PAGINA_FASE2}#${firmarPagina(p, ahora)}`;

// ---------- Estado ----------

export async function impedimento(ahora: number): Promise<Impedimento | null> {
  if (!notificador().activo) return "correo";
  if (!hayClave()) return "sin_clave";
  const { momento, confirmada } = await momentoActual(ahora);
  if (confirmada) return "confirmada";
  if (momento === "terminada") return "terminada";
  return leerPreguntas("tu") ? null : "preguntas";
}
export function estadoCorreo(r: CorreoAcceso | null | undefined, importacion: ObjectId): EstadoCorreo {
  if (!r || !r.importacion.equals(importacion) || r.estado === "enviando") return "por";
  return r.estado;
}

// ---------- Enviar ----------

type Opciones = { dias: Dias; lote: string; por: string; soloSiFalta?: boolean; noDespuesDe?: Date };
/** Envía los accesos a una persona. null: no se envió porque ya no corresponde (ver `tomarCorreo`). */
export async function enviarAcceso(p: Persona, importacion: ObjectId, { dias, ...op }: Opciones): Promise<boolean | null> {
  const inicio = new Date();
  if (!(await tomarCorreo({ inscripcion: p.id, importacion, ...op }, inicio, PLAZO_MS))) return null;
  let r: ResultadoEnvio;
  try {
    const acceso = await abrirAcceso(importacion, p.id);
    r = acceso ? await conReintento(correoAcceso({ para: p.correo, nombre: p.nombres, pais: p.pais, pagina: enlacePagina(p, inicio.getTime()), acceso, dias })) : { ok: false, error: "Ya no tiene acceso" };
  } catch (e) {
    // Estos mensajes no traen credenciales: dicen si cambió la clave o si el dato se alteró.
    r = { ok: false, error: e instanceof Error ? e.message : "error" };
  }
  await cerrarCorreo(p.id, op.lote, r, new Date());
  return r.ok;
}
async function conReintento(c: Correo): Promise<ResultadoEnvio> {
  const r = await notificador().enviar(c);
  if (r.ok || r.desactivado) return r;
  await esperar(ESPERA_REINTENTO_MS);
  return notificador().enviar(c);
}

export type Tanda = { enviados: number; fallidos: number; quedan: number; detenido: boolean };
export async function enviarTanda(fuente: Personas, alcance: Alcance, actor: Actor, pedido: { quienes: "falta" | "todas"; lote: string }): Promise<({ ok: true } & Tanda) | { ok: false; error: Impedimento }> {
  const inicio = Date.now(), no = await impedimento(inicio);
  if (no) return { ok: false, error: no };
  const [{ personas, accesos }, registros, dias] = await Promise.all([gente(fuente, alcance), leerCorreos(), diasFase2()]);
  const soloSiFalta = pedido.quienes === "falta";
  const faltan = personas.filter((p) => {
    const r = registros.get(p.id);
    return p.estado === "con" && r?.lote !== pedido.lote && !(soloSiFalta && estadoCorreo(r, accesos.get(p.id)!.importacion) === "enviado");
  });
  const t: Tanda = { enviados: 0, fallidos: 0, quedan: 0, detenido: false };
  const enCurso = new Set<Promise<void>>();
  let seguidos = 0, i = 0;
  for (; i < faltan.length && Date.now() - inicio < MAX_TANDA_MS; i++) {
    if (seguidos >= FALLOS_SEGUIDOS) { t.detenido = true; break; }
    if (enCurso.size >= A_LA_VEZ) await Promise.race(enCurso);
    const p = faltan[i]!;
    const envio: Promise<void> = enviarAcceso(p, accesos.get(p.id)!.importacion, { dias, lote: pedido.lote, por: actor.nombre, soloSiFalta }).then((ok) => {
      if (ok) { t.enviados++; seguidos = 0; } else if (ok === false) { t.fallidos++; seguidos++; }
    }).finally(() => enCurso.delete(envio));
    enCurso.add(envio);
    await esperar(PAUSA_MS);
  }
  await Promise.all(enCurso);
  t.detenido ||= seguidos >= FALLOS_SEGUIDOS;
  t.quedan = faltan.length - i;
  return { ok: true, ...t };
}

export type EnvioUno = { ok: true } | { ok: false; error: Impedimento | "no_encontrado" | "ocupado" | "fallo" };
/** Envía los accesos a una sola persona desde el panel, corrigiendo antes su dirección si hace falta. */
export async function enviarAUna(
  fuente: Personas, alcance: Alcance, actor: Actor, inscripcion: string,
  corregir: { correo: string; guardar: (id: string, correo: string, actor: Actor) => Promise<boolean>; registrar: (radicado: string) => Promise<void> } | null,
): Promise<EnvioUno & { radicado?: string }> {
  const no = await impedimento(Date.now());
  if (no) return { ok: false, error: no };
  const persona = await conAcceso(fuente, inscripcion);
  if (!persona || !alcance.paises.includes(persona.p.pais)) return { ok: false, error: "no_encontrado" };
  let { p } = persona;
  if (corregir && corregir.correo !== p.correo) {
    if (!(await corregir.guardar(p.id, corregir.correo, actor))) return { ok: false, error: "ocupado" };
    p = { ...p, correo: corregir.correo };
    await corregir.registrar(p.radicado);
  }
  const ok = await enviarAcceso(p, persona.importacion, { dias: await diasFase2(), lote: randomUUID(), por: actor.nombre });
  return ok ? { ok: true, radicado: p.radicado } : { ok: false, error: ok === null ? "ocupado" : "fallo", radicado: p.radicado };
}

/** La persona y su acceso vigente. null: no está en la fase 2, está marcada como repetida o no tiene acceso. */
export async function conAcceso(fuente: Personas, inscripcion: string): Promise<{ p: Persona; importacion: ObjectId } | null> {
  const p = await enLaFase(fuente, inscripcion);
  const vigente = p && (await vigentes(await leerImportaciones(), inscripcion)).get(inscripcion);
  return vigente ? { p, importacion: vigente.importacion } : null;
}
export async function enLaFase(fuente: Personas, inscripcion: string): Promise<Persona | null> {
  if (!/^[0-9a-f]{24}$/.test(inscripcion) || !(await estaEnFase(inscripcion, 2))) return null;
  const [[p], repetidas] = await Promise.all([fuente.porIds([inscripcion]), fuente.repetidas([inscripcion])]);
  return p && !repetidas.has(inscripcion) ? p : null;
}
