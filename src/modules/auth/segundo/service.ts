// Segundo paso al entrar: después de la contraseña, un código de seis cifras de una app de autenticación.
// Cada persona lo activa en «Mi cuenta»; Administración puede exigirlo a todos y quitárselo a quien perdió el celular.
// La contraseña correcta no abre la sesión: entrega un pase corto (firmado, 5 minutos) que solo sirve para escribir el código.
import "server-only";
import { encode } from "uqr";
import { hashIp } from "@/shared/security/hash";
import { firmarEnlace, verificarEnlace } from "@/shared/security/firma";
import { consumir, reiniciarUsos } from "@/shared/security/rateLimit";
import { compararClave } from "../password";
import { buscarConHash, buscarPorId, marcarIngreso, registrarAuditoria, type UsuarioPublico } from "../repository";
import { crearToken } from "../sesion";
import { MAX_CODIGOS, MINUTOS_ACTIVAR, MINUTOS_BLOQUEO, MINUTOS_PASE } from "../config/acceso";
import { activar, cambiarRecuperacion, esObligatorio, guardarObligatorio, guardarPendiente, leerSegundo, quitar, usarPaso, usarRecuperacion } from "./almacen";
import { aBase32, cifrarClave, descifrarClave, huellaCodigo, normalizarCodigo, nuevaClave, nuevosCodigos, pasoQueCoincide, uriApp } from "./totp";

export { esObligatorio };

type Ctx = { ip: string; ahora?: number };
type Limite = { ok: false; error: "limite"; reintentarEnSeg: number };
const VENTANA = MINUTOS_BLOQUEO * 60_000;

// El propósito lleva la versión de la sesión: cambiar la contraseña o cerrar sesiones anula los pases pendientes.
const proposito = (version: number) => `segundo-paso:${version}`;

export const crearPase = (u: Pick<UsuarioPublico, "_id" | "tokenVersion">, ahora: number): string =>
  firmarEnlace(u._id.toHexString(), proposito(u.tokenVersion ?? 0), MINUTOS_PASE / 1440, ahora);

/** El usuario de un pase vigente. El id viaja a la vista, pero sin la firma no vale. */
async function usuarioDelPase(pase: string | undefined, ahora: number): Promise<UsuarioPublico | null> {
  if (!pase) return null;
  let id: unknown;
  try {
    id = (JSON.parse(Buffer.from(pase.split(".")[0] ?? "", "base64url").toString("utf8")) as { i?: unknown }).i;
  } catch {
    return null;
  }
  const u = typeof id === "string" ? await buscarPorId(id) : null;
  if (!u || !u.activo || verificarEnlace(pase, proposito(u.tokenVersion ?? 0), ahora) !== u._id.toHexString()) return null;
  return u;
}

export const paseVigente = async (pase: string | undefined, ahora = Date.now()): Promise<boolean> => !!(await usuarioDelPase(pase, ahora))?.segundoPaso;

/** Comprueba un código de la app o de recuperación, y lo gasta. Un acierto reinicia la cuenta de intentos. */
async function comprobar(id: string, escrito: string, ahora: number): ReturnType<typeof revisar> {
  const r = await revisar(id, escrito, ahora);
  if (r) await reiniciarUsos("segundo", id, VENTANA, ahora);
  return r;
}

async function revisar(id: string, escrito: string, ahora: number): Promise<{ via: "app" } | { via: "recuperacion"; quedan: number } | null> {
  const codigo = normalizarCodigo(escrito);
  if (/^\d{6}$/.test(codigo)) {
    const s = await leerSegundo(id);
    const clave = s?.clave ? descifrarClave(s.clave, id) : null;
    if (s?.clave && !clave) console.error("[auth] No se pudo leer una clave del segundo paso: ¿cambió SESSION_SECRET?");
    const paso = clave ? pasoQueCoincide(clave, codigo, ahora) : null;
    return paso !== null && (await usarPaso(id, s!.clave!, paso)) ? { via: "app" } : null;
  }
  const quedan = codigo.length === 12 ? await usarRecuperacion(id, huellaCodigo(codigo, id)) : null;
  return quedan === null ? null : { via: "recuperacion", quedan };
}

/** Los intentos se cuentan antes de comprobar: muchos envíos a la vez no pasan del límite. */
async function limitar(tipo: string, id: string, ahora: number): Promise<Limite | null> {
  const r = await consumir(tipo, id, MAX_CODIGOS, VENTANA, ahora);
  return r.permitido ? null : { ok: false, error: "limite", reintentarEnSeg: r.reintentarEnSeg };
}

export type ResultadoCodigo =
  | { ok: true; token: string; debeCambiarClave: boolean; quedan?: number }
  | { ok: false; error: "pase" | "codigo" }
  | Limite;

/** Segundo paso del ingreso: con el pase y un código correcto abre la sesión. */
export async function ingresarConCodigo(pase: string | undefined, codigo: string, ctx: Ctx): Promise<ResultadoCodigo> {
  const ahora = ctx.ahora ?? Date.now();
  const u = await usuarioDelPase(pase, ahora);
  if (!u?.segundoPaso) return { ok: false, error: "pase" };
  const id = u._id.toHexString();
  const base = { usuario: u.usuario, usuarioId: u._id, ipHash: hashIp(ctx.ip), en: new Date(ahora) };
  const lleno = await limitar("segundo", id, ahora);
  if (lleno) return lleno;
  const r = await comprobar(id, codigo, ahora);
  if (!r) {
    await registrarAuditoria({ accion: "login_fallido", ...base, detalle: "segundo_paso" });
    return { ok: false, error: "codigo" };
  }
  await marcarIngreso(u._id, new Date(ahora));
  await registrarAuditoria({ accion: "login_ok", ...base, detalle: r.via === "app" ? "segundo_paso" : `recuperacion; quedan=${r.quedan}` });
  return { ok: true, token: crearToken(id, u.tokenVersion ?? 0, ahora), debeCambiarClave: !!u.debeCambiarClave, ...(r.via === "recuperacion" ? { quedan: r.quedan } : {}) };
}

// ---------- Mi cuenta ----------

export type EstadoSegundo = { activo: boolean; desde?: string; recuperacion: number; obligatorio: boolean };

export async function estadoSegundo(id: string): Promise<EstadoSegundo> {
  const [s, obligatorio] = await Promise.all([leerSegundo(id), esObligatorio()]);
  return { activo: !!s?.clave, ...(s?.activoDesde ? { desde: s.activoDesde.toISOString() } : {}), recuperacion: s?.recuperacion?.length ?? 0, obligatorio };
}

type ErrorCuenta = { ok: false; error: "clave" | "codigo" | "activo" | "inactivo" | "vencido" } | Limite;

/** Pide otra vez la contraseña: con un equipo desbloqueado no basta para cambiar cómo se entra. */
async function conClave(id: string, clave: string, ahora: number): Promise<{ ok: true; u: UsuarioPublico } | ErrorCuenta> {
  const lleno = await limitar("segundo-clave", id, ahora);
  if (lleno) return lleno;
  const u = await buscarConHash(id);
  if (!u || !(await compararClave(clave, u.passwordHash))) return { ok: false, error: "clave" };
  await reiniciarUsos("segundo-clave", id, VENTANA, ahora);
  return { ok: true, u };
}

export type Preparado = { ok: true; clave: string; qr: { lado: number; trazo: string } };

/** Primer paso para activarlo: entrega la clave y su código QR. No cambia nada hasta confirmar un código. */
export async function prepararSegundo(id: string, clave: string, ctx: Ctx): Promise<Preparado | ErrorCuenta> {
  const ahora = ctx.ahora ?? Date.now();
  const c = await conClave(id, clave, ahora);
  if (!c.ok) return c;
  if (c.u.segundoPaso) return { ok: false, error: "activo" };
  const nueva = nuevaClave();
  await guardarPendiente(id, cifrarClave(nueva, id), new Date(ahora + MINUTOS_ACTIVAR * 60_000));
  const { data, size } = encode(uriApp(nueva, c.u.correo ?? c.u.usuario), { ecc: "M" });
  const trazo = data.flatMap((fila, y) => fila.map((lleno, x) => (lleno ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return { ok: true, clave: aBase32(nueva).replace(/(.{4})(?=.)/g, "$1 "), qr: { lado: size, trazo } };
}

/** Confirma el primer código: queda activo, cierra las demás sesiones y entrega los códigos de recuperación una vez. */
export async function activarSegundo(id: string, codigo: string, ctx: Ctx): Promise<{ ok: true; codigos: string[]; token: string } | ErrorCuenta> {
  const ahora = ctx.ahora ?? Date.now();
  const lleno = await limitar("segundo", id, ahora);
  if (lleno) return lleno;
  const p = (await leerSegundo(id))?.pendiente;
  const clave = p && p.vence.getTime() > ahora ? descifrarClave(p.clave, id) : null;
  if (!p || !clave) return { ok: false, error: "vencido" };
  const paso = pasoQueCoincide(clave, normalizarCodigo(codigo), ahora);
  if (paso === null) return { ok: false, error: "codigo" };
  const codigos = nuevosCodigos();
  if (!(await activar(id, p.clave, paso, codigos.map((x) => huellaCodigo(x, id)), new Date(ahora)))) return { ok: false, error: "vencido" };
  const u = await buscarPorId(id);
  if (!u) return { ok: false, error: "vencido" };
  await reiniciarUsos("segundo", id, VENTANA, ahora);
  await registrarAuditoria({ accion: "segundo_activado", usuario: u.usuario, usuarioId: u._id, ipHash: hashIp(ctx.ip) });
  return { ok: true, codigos, token: crearToken(id, u.tokenVersion ?? 0, ahora) };
}

/** Códigos de recuperación nuevos; los anteriores dejan de servir. */
export async function renovarCodigos(id: string, clave: string, ctx: Ctx): Promise<{ ok: true; codigos: string[] } | ErrorCuenta> {
  const c = await conClave(id, clave, ctx.ahora ?? Date.now());
  if (!c.ok) return c;
  const codigos = nuevosCodigos();
  if (!(await cambiarRecuperacion(id, codigos.map((x) => huellaCodigo(x, id))))) return { ok: false, error: "inactivo" };
  await registrarAuditoria({ accion: "segundo_codigos", usuario: c.u.usuario, usuarioId: c.u._id, ipHash: hashIp(ctx.ip) });
  return { ok: true, codigos };
}

/** La persona lo quita (p. ej. para pasarlo a otro celular): pide la contraseña y un código. Si es obligatorio, el panel le pide activarlo de nuevo. */
export async function desactivarSegundo(id: string, clave: string, codigo: string, ctx: Ctx): Promise<{ ok: true; token: string } | ErrorCuenta> {
  const ahora = ctx.ahora ?? Date.now();
  const c = await conClave(id, clave, ahora);
  if (!c.ok) return c;
  if (!c.u.segundoPaso) return { ok: false, error: "inactivo" };
  const lleno = await limitar("segundo", id, ahora);
  if (lleno) return lleno;
  if (!(await comprobar(id, codigo, ahora))) return { ok: false, error: "codigo" };
  await quitar(id);
  await registrarAuditoria({ accion: "segundo_quitado", usuario: c.u.usuario, usuarioId: c.u._id, ipHash: hashIp(ctx.ip) });
  const u = await buscarPorId(id);
  return { ok: true, token: crearToken(id, u?.tokenVersion ?? 0, ahora) };
}

// ---------- Administración ----------

/** Se lo quita a quien perdió el celular y sus códigos. Si es obligatorio, lo activa otra vez al entrar. */
export async function quitarSegundoA(id: string, por: string): Promise<boolean> {
  const u = await buscarPorId(id);
  if (!u || !(await quitar(id))) return false;
  await registrarAuditoria({ accion: "segundo_quitado", usuario: u.usuario, usuarioId: u._id, por });
  return true;
}

/** Exigirlo a todos. Quien lo exige debe tenerlo ya: así nadie deja al equipo por fuera sin haberlo probado. */
export async function exigirSegundo(exigir: boolean, actor: { id: string; usuario: string }): Promise<{ ok: true } | { ok: false; error: "propio" }> {
  const u = await buscarPorId(actor.id);
  if (exigir && !u?.segundoPaso) return { ok: false, error: "propio" };
  await guardarObligatorio(exigir, actor.usuario, new Date());
  await registrarAuditoria({ accion: "segundo_obligatorio", usuario: actor.usuario, ...(u ? { usuarioId: u._id } : {}), detalle: exigir ? "si" : "no" });
  return { ok: true };
}
