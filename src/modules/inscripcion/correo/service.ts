// Correo de confirmación de la inscripción. Corre DESPUÉS de responder al navegador (after() en la ruta): nunca
// bloquea ni hace fallar la inscripción. Reglas:
// - Un correo por inscripción y destinatario (registro único en insc_correos); reintentar no lo duplica.
// - Si la persona es menor y dio el correo del adulto responsable, el adulto recibe su propio correo (no CC).
// - Si SES falla, se reintenta con espera creciente, hasta MAX_INTENTOS; después queda "fallido" y el panel
//   permite reenviarlo. Sin las variables de SES no se envía nada: el registro queda "pendiente".
import "server-only";
import { ObjectId } from "mongodb";
import { avisar } from "@/shared/alertas/avisar";
import { etapaDe } from "@/shared/config/convocatoria";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { CORREO_DESACTIVADO, notificador } from "@/shared/notificaciones/notificador";
import { correoConfirmacion } from "../config/correo";
import type { Trato } from "../config/tipos";
import { cargarDefinicion } from "../paises/cargar";
import { coleccion } from "../repository";
import * as repo from "./repository";

export const MAX_INTENTOS = 3;
/** Espera antes del 2.º y del 3.º intento. */
export const ESPERAS_MS = [2_000, 6_000] as const;
/** Cuánto tiempo queda tomado un registro mientras se envía (más que 3 intentos de 8 s más las esperas). */
const PLAZO_MS = 60_000;

export type OpcionesEnvio = { ahora?: () => Date; esperar?: (ms: number) => Promise<void> };
const esperaReal = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let esperaPorDefecto = esperaReal;
/** Solo para pruebas: reemplaza la espera entre intentos (undefined vuelve a la real). */
export function usarEspera(f: ((ms: number) => Promise<void>) | undefined): void {
  esperaPorDefecto = f ?? esperaReal;
}

const anioDe = (convocatoria: string) => /(\d{4})/.exec(convocatoria)?.[1] ?? "";

/** Crea los registros (persona y, si corresponde, adulto) y envía los que falten. Nunca lanza. */
export async function confirmarInscripcion(inscripcionId: string | ObjectId, op: OpcionesEnvio = {}): Promise<repo.RegistroCorreo[]> {
  try {
    const id = typeof inscripcionId === "string" ? new ObjectId(inscripcionId) : inscripcionId;
    const registros = await prepararRegistros(id, op);
    const resultado: repo.RegistroCorreo[] = [];
    for (const r of registros) resultado.push(r.estado === "pendiente" || r.estado === "enviando" ? await enviarRegistro(r, op) : r);
    return resultado;
  } catch (e) {
    console.error("[correo] No se pudo procesar la confirmación:", e instanceof Error ? e.message : "error");
    return [];
  }
}

/**
 * Reenvío manual (panel, solo Administración) de una de las confirmaciones, a la dirección que hoy tiene la inscripción.
 * null: ese correo no aplica (no hay acudiente, o usa el mismo buzón que la persona).
 */
export async function reenviarConfirmacion(inscripcionId: ObjectId, tipo: repo.TipoCorreo, op: OpcionesEnvio = {}): Promise<repo.RegistroCorreo | null> {
  const ahora = (op.ahora ?? (() => new Date()))();
  const { destinatarios } = await destinatariosDe(inscripcionId);
  const r = (await prepararRegistros(inscripcionId, op)).find((x) => x.tipo === tipo);
  if (!r) return null;
  await repo.reiniciar(r._id!, destinatarios[tipo]!, ahora);
  return enviarRegistro({ ...r, estado: "pendiente", destinatario: destinatarios[tipo]! }, op);
}

export const correosDeInscripcion = (inscripcionId: ObjectId) => repo.deInscripcion(inscripcionId);
export const contarCorreosSinEnviar = repo.contarSinEnviar;

async function destinatariosDe(id: ObjectId): Promise<{ base: Pick<repo.RegistroCorreo, "inscripcionId" | "radicado" | "convocatoria" | "pais"> | null; destinatarios: Partial<Record<repo.TipoCorreo, string>> }> {
  const doc = await (await coleccion()).findOne({ _id: id }, { projection: { radicado: 1, convocatoria: 1, pais: 1, correo: 1, acudiente: 1 } });
  if (!doc) return { base: null, destinatarios: {} };
  const adulto = doc.acudiente?.correo;
  return {
    base: { inscripcionId: id, radicado: doc.radicado, convocatoria: doc.convocatoria, pais: doc.pais },
    // Mismo buzón que la persona: un solo correo basta.
    destinatarios: { confirmacion: doc.correo, ...(adulto && adulto.toLowerCase() !== doc.correo.toLowerCase() ? { confirmacion_adulto: adulto } : {}) },
  };
}

async function prepararRegistros(id: ObjectId, op: OpcionesEnvio): Promise<repo.RegistroCorreo[]> {
  const { base, destinatarios } = await destinatariosDe(id);
  const ahora = (op.ahora ?? (() => new Date()))(), registros: repo.RegistroCorreo[] = [];
  for (const tipo of repo.TIPOS_CORREO) {
    const destinatario = destinatarios[tipo];
    if (base && destinatario) registros.push(await repo.asegurarRegistro({ ...base, tipo, destinatario }, ahora));
  }
  return registros;
}

async function armarCorreo(r: repo.RegistroCorreo) {
  const doc = await (await coleccion()).findOne({ _id: r.inscripcionId }, { projection: { nombres: 1, acudiente: 1, pais: 1, convocatoria: 1, radicado: 1 } });
  if (!doc) return null;
  const def = await cargarDefinicion(doc.pais);
  const trato: Trato = def?.config.trato ?? (doc.pais === "uy" ? "vos" : "tu");
  return correoConfirmacion({
    para: r.destinatario,
    destinatario: r.tipo === "confirmacion_adulto" ? "adulto" : "persona",
    trato,
    etapa: etapaDe(doc.pais),
    paisSlug: doc.pais,
    pais: NOMBRE_PAIS[doc.pais],
    anio: anioDe(doc.convocatoria),
    radicado: doc.radicado,
    nombre: doc.nombres,
    adulto: r.tipo === "confirmacion_adulto" ? doc.acudiente?.nombres : undefined,
  });
}

async function enviarRegistro(registro: repo.RegistroCorreo, op: OpcionesEnvio): Promise<repo.RegistroCorreo> {
  const reloj = op.ahora ?? (() => new Date());
  const esperar = op.esperar ?? esperaPorDefecto;
  const n = notificador();
  if (!n.activo) {
    // Sin SES: queda pendiente, sin gastar intentos, para reenviarlo cuando haya configuración.
    const ultimoError = CORREO_DESACTIVADO;
    if (registro.estado === "pendiente") await repo.actualizar(registro._id!, { ultimoError, actualizadoEn: reloj() });
    return { ...registro, ultimoError };
  }

  const tomado = await repo.tomar(registro._id!, reloj(), PLAZO_MS);
  if (!tomado) return registro; // otro proceso lo está enviando o ya lo envió
  const correo = await armarCorreo(tomado);
  if (!correo) {
    await repo.actualizar(tomado._id!, { estado: "fallido", ultimoError: "La inscripción ya no existe", actualizadoEn: reloj() }, ["bloqueadoHasta"]);
    return { ...tomado, estado: "fallido" };
  }

  let intentos = tomado.intentos;
  let ultimoError = tomado.ultimoError;
  while (intentos < MAX_INTENTOS) {
    if (intentos > tomado.intentos) await esperar(ESPERAS_MS[Math.min(intentos - tomado.intentos - 1, ESPERAS_MS.length - 1)]!);
    intentos++;
    const r = await n.enviar(correo);
    if (r.ok) {
      const fin = { estado: "enviado" as const, intentos, messageId: r.messageId, enviadoEn: reloj(), actualizadoEn: reloj() };
      await repo.actualizar(tomado._id!, fin, ["bloqueadoHasta", "ultimoError"]);
      return { ...tomado, ...fin, ultimoError: undefined };
    }
    ultimoError = r.error;
    await repo.actualizar(tomado._id!, { intentos, ultimoError, actualizadoEn: reloj() });
  }
  const fin = { estado: "fallido" as const, intentos, ultimoError, actualizadoEn: reloj() };
  await repo.actualizar(tomado._id!, fin, ["bloqueadoHasta"]);
  await avisar("correo_fallido", ultimoError);
  return { ...tomado, ...fin };
}
