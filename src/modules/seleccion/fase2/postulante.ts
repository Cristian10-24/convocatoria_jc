// Página del postulante. Entra quien abre el enlace de su correo; nunca devuelve el usuario, la contraseña ni la dirección
// completa. Fuera del plazo se puede consultar, pero no pedir accesos ni responder.
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { avisar } from "@/shared/alertas/avisar";
import { notificador } from "@/shared/notificaciones/notificador";
import { verificarEnlace } from "@/shared/security/firma";
import { consumir } from "@/shared/security/rateLimit";
import { abrirAcceso } from "../accesos/service";
import type { Persona, Personas } from "../tipos";
import type { Acceso, EstadoFase2, Respuestas } from "./api";
import { correoEnmascarado, fechasFase2, leerPreguntas, MAX_ENVIOS_DIA, MINUTOS_OTRO_ENVIO, quedan, respuestaCompleta, tratoDe } from "./config";
import { puntajes } from "./avance";
import { correoEnlace } from "./correos";
import { conAcceso, enlacePagina, enLaFase, enviarAcceso, mensajeAcceso, firmarPagina, huellaCorreo, PROPOSITO } from "./envio";
import { momentoActual } from "./momento";
import { guardarRespuestas, leerCorreo, leerTareas, marcarAbierta } from "./repository";

const MINUTO = 60_000, DIA = 24 * 60 * MINUTO;
const ESPERA_MS = MINUTOS_OTRO_ENVIO * MINUTO;

type Quien = { p: Persona; vencido: boolean };
/** Quién abre la página. Un enlace vencido solo sirve para pedir otro. null: no es válido o ya no está en la fase 2. */
async function quien(fuente: Personas, token: string, ahora: number): Promise<Quien | null> {
  const vigente = verificarEnlace(token, PROPOSITO, ahora);
  const crudo = vigente ?? verificarEnlace(token, PROPOSITO, 0);
  if (!crudo) return null;
  const [id, huella] = JSON.parse(crudo) as [string, string];
  const p = await enLaFase(fuente, id);
  return p && huellaCorreo(p.correo) === huella ? { p, vencido: !vigente } : null;
}

async function verAcceso(fuente: Personas, id: string): Promise<Acceso> {
  const [a, r] = await Promise.all([conAcceso(fuente, id), leerCorreo(id)]);
  // Hasta que el equipo no le envíe estos accesos, están en camino.
  if (!a || !r?.enviadoEn || !r.importacion.equals(a.importacion)) return { estado: "en_camino" };
  const acceso = await abrirAcceso(a.importacion, id).catch(() => null);
  return acceso ? { estado: "enviado", enlace: acceso.enlace, enviadoEn: r.enviadoEn.getTime(), otroDesde: r.enviadoEn.getTime() + ESPERA_MS } : { estado: "en_camino" };
}

/** Con carga alta, cada persona tiene su propio límite: muchas pueden compartir la red de un colegio. */
const dentroDelLimite = async (id: string, ahora: number) => (await consumir("fase2-pagina", id, 600, 15 * MINUTO, ahora)).permitido;

type Fallo = { ok: false; error: "enlace" | "limite" | "cerrada" | "correo" | "datos" };

export async function verFase2(fuente: Personas, token: string, ahora = Date.now()): Promise<{ ok: true; estado: EstadoFase2 } | Fallo> {
  const q = await quien(fuente, token, ahora);
  if (!q) return { ok: true, estado: { tipo: "no_valido" } };
  const { p } = q, trato = tratoDe(p.pais), correo = correoEnmascarado(p.correo);
  if (!(await dentroDelLimite(p.id, ahora))) return { ok: false, error: "limite" };
  const { dias, momento } = await momentoActual(ahora), fechas = fechasFase2(dias, p.pais);
  if (q.vencido) return { ok: true, estado: { tipo: "vencido", correo, momento, fechas, trato } };
  const [acceso, t, prueba] = await Promise.all([verAcceso(fuente, p.id), leerTareas(p.id), puntajes(p.id)]);
  return {
    ok: true,
    estado: {
      tipo: "abierto",
      pase: firmarPagina(p, ahora),
      vista: {
        clave: createHash("sha256").update(`borrador:${p.id}`).digest("base64url").slice(0, 12),
        nombre: p.nombres.split(" ")[0]!, pais: p.pais, trato, correo, momento, fechas, quedan: quedan(dias, ahora), acceso, abrioLaPrueba: Boolean(t?.abrioEn),
        pruebaRealizada: prueba.get(p.id)?.en ?? null,
        preguntas: t?.preguntas ?? leerPreguntas(trato), respuestas: t?.respuestas ?? null, guardadoEn: t?.guardadoEn?.getTime() ?? null, enviadasEn: t?.enviadasEn?.getTime() ?? null,
      },
    },
  };
}

/** Vuelve a enviar usuario, contraseña y enlace al correo registrado. */
export async function pedirAccesos(fuente: Personas, token: string, ahora = Date.now()): Promise<{ ok: true; acceso: Acceso } | Fallo> {
  const q = await quien(fuente, token, ahora);
  if (!q || q.vencido) return { ok: false, error: "enlace" };
  const { momento } = await momentoActual(ahora);
  if (momento === "terminada") return { ok: false, error: "cerrada" };
  const { id } = q.p;
  const [a, r] = await Promise.all([conAcceso(fuente, id), leerCorreo(id)]);
  if (!a || !r?.enviadoEn) return { ok: false, error: "enlace" };
  if (r.enviadoEn.getTime() + ESPERA_MS > ahora || !(await consumir("fase2-accesos", id, MAX_ENVIOS_DIA, DIA, ahora)).permitido) return { ok: false, error: "limite" };
  const ok = notificador().activo && (await enviarAcceso(q.p, a.importacion, { mensaje: await mensajeAcceso(), lote: randomUUID(), por: "postulante", noDespuesDe: new Date(ahora - ESPERA_MS) }));
  if (ok === null) return { ok: false, error: "limite" };
  if (!ok) {
    await avisar("accesos_fallidos", "Lo pidió una persona desde su página.");
    return { ok: false, error: "correo" };
  }
  return { ok: true, acceso: await verAcceso(fuente, id) };
}

/** Envía un enlace nuevo a la página, sin credenciales. Sirve con el enlace vencido. */
export async function pedirEnlace(fuente: Personas, token: string, ahora = Date.now()): Promise<{ ok: true } | Fallo> {
  const q = await quien(fuente, token, ahora);
  if (!q) return { ok: false, error: "enlace" };
  if ((await momentoActual(ahora)).momento === "terminada") return { ok: false, error: "cerrada" };
  const { p } = q;
  if (!(await consumir("fase2-enlace", p.id, 1, ESPERA_MS, ahora)).permitido || !(await consumir("fase2-enlace-dia", p.id, MAX_ENVIOS_DIA, DIA, ahora)).permitido) return { ok: false, error: "limite" };
  const r = await notificador().enviar(correoEnlace({ para: p.correo, nombre: p.nombres, pais: p.pais, pagina: enlacePagina(p, ahora) }));
  return r.ok ? { ok: true } : { ok: false, error: "correo" };
}

/** Deja anotado que abrió la prueba, para mostrar «Esperando el resultado». */
export async function abrirPrueba(fuente: Personas, token: string, ahora = Date.now()): Promise<boolean> {
  const q = await quien(fuente, token, ahora);
  if (!q || q.vencido || (await momentoActual(ahora)).momento !== "abierta" || !(await dentroDelLimite(q.p.id, ahora))) return false;
  await marcarAbierta(q.p.id, new Date(ahora));
  return true;
}

/** Guarda lo escrito o, con `enviar`, lo entrega: después ya no se cambia. */
export async function responder(fuente: Personas, token: string, respuestas: Respuestas, enviar: boolean, ahora = Date.now()): Promise<{ ok: true; guardadoEn: number; enviadasEn: number | null } | Fallo> {
  const q = await quien(fuente, token, ahora);
  if (!q || q.vencido) return { ok: false, error: "enlace" };
  const preguntas = leerPreguntas(tratoDe(q.p.pais));
  if (!preguntas || (await momentoActual(ahora)).momento !== "abierta") return { ok: false, error: "cerrada" };
  if (!(await dentroDelLimite(q.p.id, ahora))) return { ok: false, error: "limite" };
  if (enviar && !(respuestaCompleta(respuestas.a) && respuestaCompleta(respuestas.b))) return { ok: false, error: "datos" };
  const limpias = enviar ? { a: respuestas.a.trim(), b: respuestas.b.trim() } : respuestas;
  if (await guardarRespuestas(q.p.id, limpias, enviar ? { preguntas } : null, new Date(ahora))) return { ok: true, guardadoEn: ahora, enviadasEn: enviar ? ahora : null };
  // Ya las había enviado (otra pestaña, o un reintento cuya primera respuesta se perdió): vale lo enviado.
  const t = await leerTareas(q.p.id);
  return { ok: true, guardadoEn: t!.guardadoEn!.getTime(), enviadasEn: t!.enviadasEn!.getTime() };
}
