// Conecta «Correos» con la selección y las inscripciones (un módulo no importa de otro: se unen aquí, en `app`): quién recibe
// cada correo, quién queda por fuera y por qué. Lo pesado se lee una vez por petición.
import "server-only";
import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import type { NextResponse } from "next/server";
import { aLocal, fechaHora, limiteALocal } from "@/shared/config/calendario";
import { plazoConvocatoria } from "@/shared/config/convocatoria";
import { entorno } from "@/shared/config/env";
import { FASE_1, FASE_2 } from "@/shared/config/fases";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { armarCorreo } from "@/shared/correos/armar";
import { CITA, INCOMPLETAS, partes, usaCampo, type Grupo } from "@/shared/correos/plantillas";
import { configVigente } from "@/shared/convocatoria/almacen";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import { enviarConReintento } from "@/shared/notificaciones/tanda";
import { puede } from "@/modules/auth/permisos";
import { registrarCambio, type UsuarioSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { DIAS_ENTRE_RECORDATORIOS } from "@/modules/correos/reglas";
import { citaHora, inicioTurno } from "@/modules/entrevistas/agenda";
import { citaDe } from "@/modules/entrevistas/config";
import { contexto, sinTurno, ultimoTurno, type SinTurno } from "@/modules/entrevistas/service";
import type { Canal, Contexto, Destinatario, Fuente, Fuera, Persona, Registro } from "@/modules/correos/tipos";
import { confirmado } from "@/modules/final/service";
import { HORAS_SIN_ACTIVIDAD } from "@/modules/inscripcion/borradores/contrato";
import type { Borrador } from "@/modules/inscripcion/borradores/repository";
import { borradoresIncompletos, recordar } from "@/modules/inscripcion/borradores/service";
import { acudientesPorIds, leerLugares } from "@/modules/inscripcion/panel/paraSeleccion";
import { decididas, enlacePagina, incompletosFase2, paraAccesos, type Decididas } from "@/modules/seleccion/avisos";
import type { Persona as PersonaSeleccion } from "@/modules/seleccion/tipos";
import { fuenteEntrevistas } from "./entrevistas";
import { personas } from "./personas";

const NADIE: Canal = { decidido: false, lista: [], fuera: [] };
const REPETIDA = "Inscripción repetida: ya se le escribe por la otra";
const quien = (p: PersonaSeleccion): Persona => ({ id: p.id, radicado: p.radicado, nombre: `${p.nombres} ${p.apellidos}`.trim(), pais: p.pais, ciudad: p.ciudad });
const aEllos = (p: PersonaSeleccion): Destinatario => ({ ...quien(p), para: p.correo, datos: { nombre: p.nombres, ciudad: p.ciudad } });
const fuera = (motivo: string, l: PersonaSeleccion[]): Fuera[] => (l.length ? [{ motivo, personas: l.map(quien) }] : []);
function separar<T>(l: T[], sale: (x: T) => boolean): [quedan: T[], salen: T[]] {
  const quedan: T[] = [], salen: T[] = [];
  for (const x of l) (sale(x) ? salen : quedan).push(x);
  return [quedan, salen];
}
const una = <T>(f: () => Promise<T>) => { let p: Promise<T> | undefined; return () => (p ??= f()); };

/** Una fuente por petición: comparte lo que lee entre los correos de una misma fase. */
export function fuenteCorreos(): Fuente {
  const ahoraDe = Date.now();
  const d1 = una(() => decididas(1, personas)), d2 = una(() => decididas(2, personas)), accesos = una(() => paraAccesos(personas, ahoraDe)), final = una(resultadoFinal);
  return async (clave, _fases, c, ahora) => {
    const { fase, grupo } = partes(clave);
    if (clave === INCOMPLETAS) return incompletas(c, ahora);
    if (clave === CITA) return citas(ahora);
    // Solo ciudades confirmadas. A quien está en lista de espera no se le escribe hasta que su ciudad cierre.
    if (clave === "f3-no" || clave === "f4-si" || clave === "f4-acu") { const r = await final(); return r ? porDecision(r, grupo, ahora) : NADIE; }
    if (fase !== FASE_1 && fase !== FASE_2) return NADIE;
    if (fase === FASE_2 && grupo === "rec") return (await d1()) ? recordatorioFase2(ahora) : NADIE;
    const d = await (fase === FASE_1 ? d1 : d2)();
    if (!d) return NADIE;
    if (fase === FASE_1 && grupo === "si") return conAccesos(await accesos());
    const canal = await porDecision(d, grupo, ahora);
    return fase === FASE_1 && grupo === "acu" ? trasElAcceso(canal, (await accesos()).registros) : canal;
  };
}

/** El correo a la familia dice que las instrucciones llegaron al correo de la persona: sale solo después de ese. */
function trasElAcceso(c: Canal, registros: Awaited<ReturnType<typeof paraAccesos>>["registros"]): Canal {
  const [lista, antes] = separar(c.lista, (x) => registros.get(x.id)?.estado !== "enviado");
  return {
    ...c, lista, fuera: [...(antes.length ? [{ motivo: "La persona todavía no recibe su usuario y contraseña", personas: antes }] : []), ...c.fuera],
    ...(antes.length && !lista.length ? { bloqueo: { titulo: "Primero envía los accesos a las personas", detalle: "Este correo le dice a la familia que las instrucciones ya llegaron.", enlace: { href: "/admin/correos/preparar?envio=f1-si", texto: "Ir a ese envío" } } } : {}),
  };
}

/** Con cupo, y quienes no llegaron a la nota mínima de entrevista. */
async function resultadoFinal(): Promise<Decididas | null> {
  const l = await confirmado();
  if (!l.length) return null;
  const pasan = l.flatMap((x) => x.sel), noPasan = l.flatMap((x) => x.bajo), gente = new Map((await personas.porIds([...pasan, ...noPasan])).map((p) => [p.id, p])), de = (ids: string[]) => ids.flatMap((id) => gente.get(id) ?? []);
  return { pasan: de(pasan), noPasan: de(noPasan), repetidas: new Set() };
}

async function porDecision(d: Decididas, grupo: Grupo, ahora: number): Promise<Canal> {
  const [van, repetidas] = separar(grupo === "no" ? d.noPasan : d.pasan, (p) => d.repetidas.has(p.id));
  if (grupo !== "acu") return { decidido: true, lista: van.map(aEllos), fuera: fuera(REPETIDA, repetidas) };
  // Con la edad de hoy: a quien ya cumplió 18 no se le escribe a su familia.
  const hoy = aLocal(ahora, "col").slice(0, 10), corte = `${Number(hoy.slice(0, 4)) - 18}${hoy.slice(4)}`;
  const [menores, mayores] = separar(van, (p) => p.fechaNacimiento <= corte);
  const acudientes = await acudientesPorIds(menores.map((p) => p.id));
  const [con, sin] = separar(menores, (p) => !acudientes.get(p.id)?.correo);
  const [lista, mismo] = separar(con, (p) => acudientes.get(p.id)!.correo.toLowerCase() === p.correo.toLowerCase());
  return {
    decidido: true,
    lista: lista.map((p) => { const a = acudientes.get(p.id)!; return { ...quien(p), para: a.correo, datos: { acudiente: a.nombre, nombre: p.nombres, ciudad: p.ciudad } }; }),
    fuera: [...fuera("Mayores de edad: no se le escribe a su familia", mayores), ...fuera("Sin correo del acudiente", sin), ...fuera("El acudiente usa el mismo correo que la persona", mismo), ...fuera(REPETIDA, repetidas)],
  };
}

function conAccesos(a: Awaited<ReturnType<typeof paraAccesos>>): Canal {
  const registros = new Map([...a.registros].flatMap(([id, r]): [string, Registro][] => (r.estado === "por" ? [] : [[id, { ...r, estado: r.estado }]])));
  return {
    decidido: true, lista: a.con.map(aEllos), fuera: [...fuera("Todavía sin usuario y contraseña de la prueba", a.sin), ...fuera(REPETIDA, a.repetidas)],
    ...(a.impedimento ? { bloqueo: { titulo: "Todavía no se puede enviar", detalle: a.impedimento, enlace: { href: "/admin/seleccion/fase-2?vista=accesos", texto: "Ir a Accesos" } } } : {}),
    propio: { registros, enviar: a.enviar },
  };
}

async function recordatorioFase2(ahora: number): Promise<Canal> {
  const r = await incompletosFase2(personas, ahora), de = new Map(r.personas.map((p) => [p.id, p]));
  return {
    decidido: true, lista: r.personas.map(aEllos), fuera: [], extras: (d, en) => ({ enlace: enlacePagina(de.get(d.id)!, en) }),
    ...(r.abierta ? {} : { bloqueo: { titulo: "La fase 2 no está abierta", detalle: "Este recordatorio solo sirve mientras se puede completar.", enlace: { href: "/admin/fases", texto: "Ir a Fases" } } }),
  };
}

/** Quienes tienen una entrevista por delante. La cita va escrita en el correo: si cambia, le toca otra vez. */
async function citas(ahora: number): Promise<Canal> {
  const c = await contexto(fuenteEntrevistas, ahora);
  if (!c.agenda.jornadas || !c.personas) return NADIE;
  const gente = new Map((await personas.porIds([...c.personas.keys()])).map((p) => [p.id, p]));
  const deLista = (l: SinTurno[]) => l.flatMap((x) => gente.get(x.p.id) ?? []);
  const van = [...c.personas.values()].flatMap(({ id, repetida }) => { const p = gente.get(id), t = ultimoTurno(c, id); return p && t && !repetida && inicioTurno(t) > ahora ? [{ p, dia: t.j.dia, hora: citaHora(c.w.config, t.hora), enlace: t.j.paneles[t.p]!.enlace }] : []; });
  const [con, sin] = separar(van, (x) => !x.enlace), enlaces = new Map(con.map((x) => [x.p.id, x.enlace]));
  return {
    decidido: true,
    lista: con.map(({ p, dia, hora, enlace }) => { const d = aEllos(p); return { ...d, datos: { ...d.datos, cita: citaDe(dia, hora, p.pais) }, sobre: createHash("sha256").update(`${dia}T${hora} ${enlace}`).digest("base64url").slice(0, 16) }; }),
    fuera: [...fuera("Su panel todavía no tiene enlace de videollamada", sin.map((x) => x.p)), ...fuera("Todavía sin turno", deLista(sinTurno(c, { paises: PAISES })))],
    extras: (d) => ({ enlace: enlaces.get(d.id) }),
  };
}

/** Inscripciones sin terminar, solo de países que todavía reciben. Llevan su propio registro, con el límite y la baja de siempre. */
async function incompletas(c: Contexto, ahora: number): Promise<Canal> {
  const config = await configVigente(), cierre = new Map<PaisSlug, string | null>();
  for (const p of PAISES) {
    const plazo = plazoConvocatoria(p, { entorno: config, ahora });
    if (plazo.fase === "abierta") cierre.set(p, plazo.cierraEn ? fechaHora(limiteALocal(plazo.cierraEn, "col")) : null);
  }
  const [todos, lugares] = await Promise.all([borradoresIncompletos([...cierre.keys()]), leerLugares()]);
  const persona = (b: Borrador): Persona => ({ id: b._id.toHexString(), radicado: "Sin número todavía", nombre: [b.nombres, b.apellidos].filter(Boolean).join(" ") || "Sin nombre", pais: b.pais, ciudad: (b.sede && lugares.nombre(lugares.de(b.pais, b.sede))) || "Sin ciudad" });
  const saca = (motivo: string, l: Borrador[]): Fuera[] => (l.length ? [{ motivo, personas: l.map(persona) }] : []);
  const [a, baja] = separar(todos, (b) => Boolean(b.noRecordar));
  const [b, recientes] = separar(a, (x) => x.ultimaActividad.getTime() > ahora - HORAS_SIN_ACTIVIDAD * 3_600_000);
  const [lista, sinFecha] = usaCampo(c.texto, "fecha límite") ? separar(b, (x) => !cierre.get(x.pais)) : [b, []];
  const ultimo = (x: Borrador) => x.recordatorios?.at(-1);
  return {
    decidido: true,
    lista: lista.map((x) => ({ ...persona(x), para: x.correo, datos: { nombre: x.nombres ?? "", ciudad: persona(x).ciudad } })),
    fuera: [...saca("Pidieron no recibir recordatorios", baja), ...saca(`Escribieron en las últimas ${HORAS_SIN_ACTIVIDAD} horas`, recientes), ...saca("Su país no tiene fecha de cierre, y el texto la usa", sinFecha)],
    ...(cierre.size ? {} : { bloqueo: { titulo: "Ningún país está recibiendo inscripciones", detalle: "Este recordatorio solo sirve mientras se puede terminar la inscripción.", enlace: { href: "/admin/paises", texto: "Ir a Países y fechas" } } }),
    propio: {
      registros: new Map(lista.flatMap((x): [string, Registro][] => { const r = ultimo(x); return r ? [[x._id.toHexString(), { estado: r.estado, en: r.enviadoEn.getTime(), envios: x.recordatoriosEnviados, lote: x.recordatorioLote ?? "", ...(r.error ? { error: r.error } : {}) }]] : []; })),
      enviar: (id, lote, por, m) => recordar(new ObjectId(id), {
        convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: [...cierre.keys()] }, recordatorioLote: { $ne: lote },
        $and: [{ $or: [{ primerRecordatorioEn: { $exists: false } }, { recordatorios: { $not: { $elemMatch: { estado: "enviado", enviadoEn: { $gt: new Date(Date.now() - DIAS_ENTRE_RECORDATORIOS * 86_400_000) } } } } }] }],
      }, por, new Date(), (x, enlaces) => armarCorreo(INCOMPLETAS, m.texto, { nombre: x.nombres ?? "", ciudad: persona(x).ciudad, "fecha límite": cierre.get(x.pais) ?? "" }, { para: x.correo, enlace: enlaces.retomar, baja: enlaces.baja }), enviarConReintento, lote),
    },
  };
}

// ---------- Rutas ----------

type Accion = "correos_plantilla" | "correos_prueba" | "correos_envio" | "correos_corregido";
/** Quién hace el cambio, o la respuesta de error. Un intento sin permiso queda registrado. */
export async function gestorCorreos(req: Request, accion: string): Promise<{ usuario: UsuarioSesion } | { error: NextResponse }> {
  if (!mismoOrigen(req)) return { error: errorJson(403, "origen") };
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion;
  if (puede(sesion.usuario.rol, "gestionar_correos")) return sesion;
  await registrarCambio(sesion.usuario, "correos_denegado", accion, ipCliente(req));
  return { error: errorJson(403, "sin_permiso", { mensaje: "Tu usuario no tiene permiso para hacer esto." }) };
}
/** El cambio ya quedó guardado: si falla esta segunda constancia, no se dice que falló el cambio. */
export async function constanciaCorreos(req: Request, usuario: UsuarioSesion, accion: Accion, detalle: string): Promise<void> {
  await registrarCambio(usuario, accion, detalle, ipCliente(req)).catch((e: unknown) =>
    console.error(`[correos] Se guardó, pero no quedó el registro de auditoría (${accion}):`, e instanceof Error ? e.name : "error"));
}
export function falloCorreos(r: { error: string; mensaje: string; campo?: string }): NextResponse {
  const extra = { mensaje: r.mensaje, ...(r.campo ? { errores: { [r.campo]: r.mensaje } } : {}) };
  return r.error === "datos" ? errorJson(400, "datos_invalidos", extra) : r.error === "no_encontrado" ? errorJson(404, "no_encontrado", extra) : r.error === "correo" ? errorJson(503, "correo", extra) : errorJson(409, "conflicto", extra);
}
