// Correos por fase: plantillas, prueba, envío por tandas y seguimiento. Reglas:
// - Los destinatarios salen de lo decidido en la fase; nadie se elige a mano.
// - No se envía sin una prueba de ese mismo texto, y se confirma escribiendo cuántas personas lo reciben.
// - A cada persona le llega una vez. Los recordatorios, dos como máximo; los de contratos, mientras falte una firma.
import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { estadoFase, sumarDias, type Fase } from "@/shared/config/fases";
import { urlSitio } from "@/shared/config/sitio";
import { cambiarDoc, leerDoc, leerDocs, marcarEnvio, soltarEnvio, textoDe, textoEnUso, tomarEnvio, type DocCorreo, type TandaHecha } from "@/shared/correos/almacen";
import { armarCorreo, EJEMPLO, EXTRAS_EJEMPLO } from "@/shared/correos/armar";
import { CITA, CLAVE, clavesDe, errorTexto, fechaLimite, INCOMPLETAS, nombreClave, partes, usaCampo, type Clave, type ErrorTexto, type Grupo, type Texto } from "@/shared/correos/plantillas";
import { leerFases } from "@/shared/convocatoria/fases";
import { notificador } from "@/shared/notificaciones/notificador";
import { enviarConReintento, hacerTanda, PLAZO_ENVIO_MS } from "@/shared/notificaciones/tanda";
import { cerrarMensaje, huellaDe, leerRegistros, tomarMensaje } from "./repository";
import { leFalta, motivoDe, personas, type Cifras, type Estado, type Motivo } from "./reglas";
import type { Actor, Bloqueo, Canal, Contexto, Destinatario, Fuente, Fuera, Persona, Registro } from "./tipos";

/** Cuántos correos salen como máximo en cada tanda. */
export const TAMANO_TANDA = 250;
const PLAZO_TANDA_MS = 58_000;
/** Cada cuántos correos se mira si alguien pausó el envío: una tanda completa tarda cerca de medio minuto. */
const REVISAR_PAUSA = 10;
/** Sin tandas en este tiempo, nadie tiene la página abierta: se muestra en pausa. */
const INACTIVO_MS = 10 * 60_000;

type Fallo = { ok: false; error: "datos" | "conflicto" | "no_encontrado" | "correo"; mensaje: string; campo?: ErrorTexto["campo"] };
const no = (error: Fallo["error"], mensaje: string, campo?: ErrorTexto["campo"]): Fallo => ({ ok: false, error, mensaje, ...(campo ? { campo } : {}) });
const CAMBIO = "Alguien hizo un cambio mientras tanto y no guardamos el tuyo. Recarga la página para ver lo último.";
const cuando = (d: Date | number) => fechaHora(aLocal(typeof d === "number" ? d : d.getTime(), "col"));

// ---------- Armar ----------

type Todo = { clave: Clave; fase: Fase; grupo: Grupo; doc: DocCorreo | undefined; canal: Canal; registros: Map<string, Registro>; contexto: Contexto };
async function buscarFase(clave: string): Promise<{ clave: Clave; fase: Fase; grupo: Grupo; fases: Fase[] } | null> {
  if (!CLAVE.test(clave)) return null;
  const c = clave as Clave, p = partes(c), { fases } = await leerFases(), fase = fases.find((f) => f.id === p.fase && f.activa);
  return fase && clavesDe(fase).includes(c) ? { clave: c, fase, grupo: p.grupo, fases } : null;
}
async function reunir(fuente: Fuente, b: { clave: Clave; fase: Fase; grupo: Grupo; fases: Fase[] }, doc: DocCorreo | undefined, ahora: number, contexto?: Contexto): Promise<Todo> {
  const c = contexto ?? { texto: textoDe(doc, b.clave, b.fase), fecha: fechaLimite(b.clave, b.fases) };
  const canal = await fuente(b.clave, b.fases, c, ahora);
  return { clave: b.clave, fase: b.fase, grupo: b.grupo, doc, canal, registros: canal.propio?.registros ?? (canal.decidido ? await leerRegistros(b.clave) : new Map()), contexto: c };
}
function contar({ canal, registros, grupo }: Todo, ahora: number): Cifras {
  const c: Cifras = { total: canal.lista.length, enviados: 0, fallidos: 0, pendientes: 0 };
  for (const d of canal.lista) {
    const r = registros.get(d.id);
    if (r?.estado === "fallido") c.fallidos++;
    else if (leFalta(r, grupo, ahora, d.sobre, canal.cadaMs)) c.pendientes++;
    else c.enviados++;
  }
  return c;
}
/** Lo que impide enviar, aparte de la lista. */
function bloqueoDe({ canal, contexto, clave, fase }: Todo): Bloqueo | null {
  if (canal.bloqueo) return canal.bloqueo;
  if (!notificador().activo) return { titulo: "El envío de correos no está configurado", detalle: "Faltan las variables del servicio de correo en el servidor." };
  if (usaCampo(contexto.texto, "fecha límite") && clave !== INCOMPLETAS && !contexto.fecha)
    return { titulo: "Falta la fecha límite", detalle: `El texto usa {fecha límite}, y en «Fases» no está la fecha que necesita el correo de «${fase.nombre}».`, enlace: { href: "/admin/fases", texto: "Ir a Fases" } };
  return null;
}
const probada = (d: DocCorreo | undefined): boolean => Boolean(d?.prueba && d.prueba.version === d.version);
/** El envío como se ve: si nadie lo mueve, está en pausa. */
const enMarcha = (d: DocCorreo | undefined, ahora: number): "enviando" | "pausado" | null => {
  const e = d?.envio;
  return !e || e.estado === "terminado" ? null : e.estado === "enviando" && ahora - e.actividadEn.getTime() < INACTIVO_MS ? "enviando" : "pausado";
};
function estadoDe(t: Todo, c: Cifras, ahora: number): Estado {
  return enMarcha(t.doc, ahora) ?? (!t.canal.decidido ? "por_confirmar" : c.enviados + c.fallidos > 0 ? "enviado" : probada(t.doc) && !errorTexto(t.clave, t.contexto.texto) ? "listo" : "borrador");
}

// ---------- Listas ----------

export type FilaEnvio = { clave: Clave; grupo: Grupo; nombre: string; asunto: string; estado: Estado; cifras: Cifras; lote: string | null };
export type GrupoFase<T> = { id: string; nombre: string; inicio?: string; fin?: string; filas: T[] };
/** Los envíos de las fases que ya empezaron. Las demás salen en `luego`. */
export async function listarEnvios(fuente: Fuente, ahora = Date.now()): Promise<{ fases: GrupoFase<FilaEnvio>[]; luego: { nombre: string; inicio?: string }[] }> {
  const [{ fases }, docs] = await Promise.all([leerFases(), leerDocs()]);
  const activas = fases.filter((f) => f.activa);
  // La primera fase se muestra siempre: su recordatorio sale mientras las inscripciones están abiertas.
  const visibles = activas.filter((f, i) => i === 0 || !["programada", "sin_fechas"].includes(estadoFase(f, ahora)) || clavesDe(f).some((k) => docs.get(k)?.envio));
  return {
    luego: activas.filter((f) => !visibles.includes(f)).map((f) => ({ nombre: f.nombre, ...(f.inicio ? { inicio: f.inicio } : {}) })),
    fases: await Promise.all(visibles.map(async (fase) => ({
      id: fase.id, nombre: fase.nombre, ...(fase.inicio && fase.fin ? { inicio: fase.inicio, fin: fase.fin } : {}),
      filas: await Promise.all(clavesDe(fase).map(async (clave): Promise<FilaEnvio> => {
        const doc = docs.get(clave), t = await reunir(fuente, { clave, fase, grupo: partes(clave).grupo, fases }, doc, ahora), cifras = contar(t, ahora);
        return { clave, grupo: t.grupo, nombre: nombreClave(fase, t.grupo), asunto: t.contexto.texto.asunto, estado: estadoDe(t, cifras, ahora), cifras, lote: doc?.envio?.lote ?? null };
      })),
    }))),
  };
}

export type FilaPlantilla = {
  clave: Clave; grupo: Grupo; nombre: string; texto: Texto; version: number; editado: { por: string; en: string } | null; fecha: string | null;
  /** Ya salió, o está saliendo, con otro texto. */
  salio: "no" | "en_curso" | "si";
};
/** En las inscripciones sin terminar, cada quien ve el cierre de su país. Para el ejemplo basta la víspera de la fase 1. */
const cierreEjemplo = (f: Fase) => (f.inicio ? fechaHora(`${sumarDias(f.inicio, -1)}T23:59`) : null);
const filaPlantilla = (clave: Clave, fase: Fase, fases: Fase[], d: DocCorreo | undefined, ahora: number): FilaPlantilla => ({
  clave, grupo: partes(clave).grupo, nombre: nombreClave(fase, partes(clave).grupo), texto: textoDe(d, clave, fase), version: d?.version ?? 0,
  editado: d?.editado ? { por: d.editado.por, en: cuando(d.editado.en) } : null, fecha: clave === INCOMPLETAS ? cierreEjemplo(fase) : fechaLimite(clave, fases), salio: enMarcha(d, ahora) ? "en_curso" : d?.envio ? "si" : "no",
});
export async function listarPlantillas(ahora = Date.now()): Promise<GrupoFase<FilaPlantilla>[]> {
  const [{ fases }, docs] = await Promise.all([leerFases(), leerDocs()]);
  return fases.filter((f) => f.activa).map((f) => ({ id: f.id, nombre: f.nombre, ...(f.inicio && f.fin ? { inicio: f.inicio, fin: f.fin } : {}), filas: clavesDe(f).map((k) => filaPlantilla(k, f, fases, docs.get(k), ahora)) }));
}
/** Los correos que se pueden preparar, para el selector del asistente. */
export async function opcionesEnvio(): Promise<{ id: string; nombre: string; claves: { clave: Clave; grupo: Grupo }[] }[]> {
  return (await leerFases()).fases.filter((f) => f.activa).map((f) => ({ id: f.id, nombre: f.nombre, claves: clavesDe(f).map((clave) => ({ clave, grupo: partes(clave).grupo })) }));
}

// ---------- Un envío ----------

export type Preparacion = {
  plantilla: FilaPlantilla; estado: Estado; decidido: boolean; bloqueo: Bloqueo | null; cifras: Cifras; ya: number;
  ciudades: { nombre: string; pais: Persona["pais"]; reciben: number; fuera: number }[];
  fuera: { motivo: string; total: number; personas: Persona[] }[];
  prueba: { en: string; vigente: boolean } | null; faseNombre: string; rutaFase: string | null;
};
const MUESTRA = 30;
const soloPersona = ({ id, radicado, nombre, pais, ciudad }: Persona): Persona => ({ id, radicado, nombre, pais, ciudad });
export async function prepararEnvio(fuente: Fuente, clave: string, ahora = Date.now()): Promise<Preparacion | null> {
  const b = await buscarFase(clave);
  if (!b) return null;
  const doc = (await leerDoc(b.clave)) ?? undefined, t = await reunir(fuente, b, doc, ahora), cifras = contar(t, ahora);
  const van = t.canal.lista.filter((d) => leFalta(t.registros.get(d.id), t.grupo, ahora, d.sobre, t.canal.cadaMs));
  const deLista = new Set(van.map((d) => d.id)), recibieron = t.canal.lista.filter((d) => !deLista.has(d.id));
  const fallo = (d: Destinatario) => t.registros.get(d.id)?.estado === "fallido", grupoFuera = (motivo: string, l: Destinatario[]): Fuera[] => (l.length ? [{ motivo, personas: l }] : []);
  const fuera: Fuera[] = [...(t.canal.cadaMs ? [...grupoFuera("Ya se les recordó por correo en las últimas 24 horas", recibieron.filter((d) => !fallo(d))), ...grupoFuera("No les salió: están en el seguimiento", recibieron.filter(fallo))] : recibieron.length ? [{ motivo: t.grupo === "rec" ? "Recibieron uno hace poco, o ya recibieron dos" : "Ya recibieron este correo, o no salió y está en el seguimiento", personas: recibieron }] : []), ...t.canal.fuera];
  const ciudades = new Map<string, Preparacion["ciudades"][number]>();
  const suma = (p: Persona, campo: "reciben" | "fuera") => { const k = `${p.pais}|${p.ciudad}`, x = ciudades.get(k) ?? { nombre: p.ciudad, pais: p.pais, reciben: 0, fuera: 0 }; x[campo]++; ciudades.set(k, x); };
  for (const p of van) suma(p, "reciben");
  for (const f of fuera) for (const p of f.personas) suma(p, "fuera");
  return {
    plantilla: filaPlantilla(b.clave, b.fase, b.fases, doc, ahora), estado: estadoDe(t, cifras, ahora), decidido: t.canal.decidido, bloqueo: bloqueoDe(t), cifras, ya: cifras.enviados + cifras.fallidos,
    ciudades: [...ciudades.values()].sort((x, y) => x.pais.localeCompare(y.pais) || y.reciben - x.reciben || x.nombre.localeCompare(y.nombre, "es")),
    fuera: fuera.map((f) => ({ motivo: f.motivo, total: f.personas.length, personas: f.personas.slice(0, MUESTRA).map(soloPersona) })),
    prueba: doc?.prueba ? { en: cuando(doc.prueba.en), vigente: probada(doc) } : null, faseNombre: b.fase.nombre,
    rutaFase: b.fase.id === "f1" ? "/admin/seleccion/fase-1" : b.fase.id === "f2" ? "/admin/seleccion/fase-2" : b.clave === CITA ? "/admin/seleccion/entrevistas" : ["f3-no", "f4-si", "f4-acu"].includes(b.clave) ? "/admin/seleccion/final" : b.clave === "f4-no" || b.fase.id === "f5" ? "/admin/seleccion/contratos" : null,
  };
}

export type NoSalio = Persona & { para: string; motivo: Motivo; /** Falta corregir la dirección. */ corregir: boolean; /** Se puede cambiar desde aquí. */ editable: boolean };
export type Seguimiento = {
  clave: Clave; nombre: string; asunto: string; estado: Estado; cifras: Cifras; lote: string | null; inicio: { en: string; por: string } | null; grupo: Grupo;
  noSalieron: NoSalio[]; reintentables: number; tandas: { n: number; en: string; enviados: number; fallidos: number }[]; bloqueo: Bloqueo | null; plantilla: FilaPlantilla;
};
const faltaCorregir = (d: Destinatario, r: Registro) => motivoDe(r.error) === "direccion" && (!r.huella || r.huella === huellaDe(d.para));
export async function verSeguimiento(fuente: Fuente, clave: string, ahora = Date.now()): Promise<Seguimiento | null> {
  const b = await buscarFase(clave);
  if (!b) return null;
  const doc = (await leerDoc(b.clave)) ?? undefined, t = await reunir(fuente, b, doc, ahora), cifras = contar(t, ahora), e = doc?.envio;
  const noSalieron = t.canal.lista.flatMap((d): NoSalio[] => {
    const r = t.registros.get(d.id);
    return r?.estado === "fallido" ? [{ ...soloPersona(d), para: d.para, motivo: motivoDe(r.error), corregir: faltaCorregir(d, r), editable: b.clave !== INCOMPLETAS && !t.canal.ajena }] : [];
  });
  return {
    clave: b.clave, nombre: nombreClave(b.fase, b.grupo), asunto: textoEnUso(doc, b.clave, b.fase).asunto, estado: estadoDe(t, cifras, ahora), cifras, lote: e?.lote ?? null, inicio: e ? { en: cuando(e.iniciadoEn), por: e.por } : null, grupo: b.grupo,
    noSalieron, reintentables: noSalieron.filter((x) => !x.corregir).length, tandas: (e?.tandas ?? []).map((x, i) => ({ n: i + 1, en: cuando(x.en), enviados: x.enviados, fallidos: x.fallidos })), bloqueo: bloqueoDe(t),
    plantilla: filaPlantilla(b.clave, b.fase, b.fases, doc, ahora),
  };
}

// ---------- Plantilla y prueba ----------

const ClaveZ = z.string().regex(CLAVE);
export const CuerpoPlantilla = z.object({ clave: ClaveZ, version: z.number().int().min(0), texto: z.object({ asunto: z.string().max(300), cuerpo: z.string().max(8000), boton: z.string().max(100) }).strict() }).strict();
export async function guardarPlantilla(d: z.infer<typeof CuerpoPlantilla>, actor: Actor, ahora = new Date()): Promise<{ ok: true; cambio: boolean; version: number; nombre: string } | Fallo> {
  const b = await buscarFase(d.clave);
  if (!b) return no("no_encontrado", "Este correo ya no existe. Recarga la página.");
  const limpio: Texto = { asunto: d.texto.asunto.trim(), cuerpo: d.texto.cuerpo.replace(/\r/g, "").trim(), boton: d.texto.boton.trim() };
  const malo = errorTexto(b.clave, limpio);
  if (malo) return no("datos", malo.mensaje, malo.campo);
  const doc = await leerDoc(b.clave), antes = textoDe(doc, b.clave, b.fase), nombre = nombreClave(b.fase, b.grupo);
  if ((doc?.version ?? 0) !== d.version) return no("conflicto", CAMBIO);
  if (antes.asunto === limpio.asunto && antes.cuerpo === limpio.cuerpo && antes.boton === limpio.boton) return { ok: true, cambio: false, version: d.version, nombre };
  const ok = await cambiarDoc(b.clave, d.version, { $set: { plantilla: limpio, editado: { por: actor.nombre, usuarioId: actor.id, en: ahora } }, $inc: { version: 1 } });
  return ok ? { ok: true, cambio: true, version: d.version + 1, nombre } : no("conflicto", CAMBIO);
}

export const CuerpoPrueba = z.object({ clave: ClaveZ, version: z.number().int().min(0) }).strict();
/** Envía el correo, con datos inventados, solo a quien lo pide. */
export async function enviarPrueba(d: z.infer<typeof CuerpoPrueba>, actor: Actor & { correo?: string }, ahora = new Date()): Promise<{ ok: true; en: string; nombre: string } | Fallo> {
  const b = await buscarFase(d.clave);
  if (!b) return no("no_encontrado", "Este correo ya no existe. Recarga la página.");
  if (!actor.correo) return no("datos", "Tu usuario no tiene correo. Agrégalo en «Usuarios» para recibir la prueba.");
  if (!notificador().activo) return no("correo", "El envío de correos no está configurado en el servidor.");
  const doc = (await leerDoc(b.clave)) ?? undefined, texto = textoDe(doc, b.clave, b.fase), malo = errorTexto(b.clave, texto);
  if ((doc?.version ?? 0) !== d.version) return no("conflicto", CAMBIO);
  if (malo) return no("datos", malo.mensaje, malo.campo);
  const c = armarCorreo(b.clave, texto, { ...EJEMPLO, "fecha límite": filaPlantilla(b.clave, b.fase, b.fases, doc, ahora.getTime()).fecha ?? "(falta la fecha)" }, { ...EXTRAS_EJEMPLO(b.clave, urlSitio()), para: actor.correo });
  const r = await enviarConReintento({ ...c, asunto: `[Prueba] ${c.asunto}`, etiqueta: "prueba" });
  if (!r.ok) return no("correo", "No pudimos enviar la prueba. Inténtalo otra vez en unos minutos.");
  return (await cambiarDoc(b.clave, d.version, { $set: { prueba: { version: d.version, en: ahora, por: actor.nombre } } })) ? { ok: true, en: cuando(ahora), nombre: nombreClave(b.fase, b.grupo) } : no("conflicto", CAMBIO);
}

// ---------- Enviar ----------

const Lote = z.uuid();
export const CuerpoEnvio = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("iniciar"), clave: ClaveZ, version: z.number().int().min(0), quienes: z.enum(["pendientes", "fallidos"]), cuantos: z.number().int().min(1) }).strict(),
  z.object({ accion: z.literal("tanda"), clave: ClaveZ, lote: Lote }).strict(),
  z.object({ accion: z.literal("pausar"), clave: ClaveZ, lote: Lote }).strict(),
  z.object({ accion: z.literal("reanudar"), clave: ClaveZ, lote: Lote }).strict(),
]);
const aQuienes = (t: Todo, quienes: "pendientes" | "fallidos", ahora: number, lote?: string): Destinatario[] => t.canal.lista.filter((d) => {
  const r = t.registros.get(d.id);
  if (lote && r?.lote === lote) return false;
  return quienes === "fallidos" ? r?.estado === "fallido" && !faltaCorregir(d, r) : leFalta(r, t.grupo, ahora, d.sobre, t.canal.cadaMs);
});

export async function iniciarEnvio(fuente: Fuente, d: { clave: string; version: number; quienes: "pendientes" | "fallidos"; cuantos: number }, actor: Actor, ahora = new Date()): Promise<{ ok: true; lote: string; total: number; nombre: string } | Fallo> {
  const b = await buscarFase(d.clave);
  if (!b) return no("no_encontrado", "Este correo ya no existe. Recarga la página.");
  const doc = (await leerDoc(b.clave)) ?? undefined, ms = ahora.getTime(), t = await reunir(fuente, b, doc, ms);
  if (doc?.envio && doc.envio.estado !== "terminado") return no("conflicto", "Este envío ya está en curso. Ábrelo para seguirlo.");
  if (!t.canal.decidido) return no("conflicto", "Todavía no se sabe quién recibe este correo.");
  const bloqueo = bloqueoDe(t);
  if (bloqueo) return no("conflicto", `${bloqueo.titulo}. ${bloqueo.detalle}`);
  const malo = errorTexto(b.clave, t.contexto.texto);
  if (malo) return no("datos", malo.mensaje, malo.campo);
  if ((doc?.version ?? 0) !== d.version || !probada(doc)) return no("conflicto", "El mensaje cambió después de la última prueba. Envíate otra antes de seguir.");
  const total = aQuienes(t, d.quienes, ms).length;
  if (total !== d.cuantos) return no("conflicto", total ? `La lista cambió: ahora son ${personas(total)}. Revísala y confirma otra vez.` : "La lista cambió: ya no queda nadie por recibir este correo.");
  const lote = randomUUID();
  const ok = await cambiarDoc(b.clave, d.version, { $set: { envio: { estado: "enviando", lote, texto: t.contexto.texto, quienes: d.quienes, total, por: actor.nombre, iniciadoEn: ahora, actividadEn: ahora, tandas: [] } } },
    { $or: [{ envio: { $exists: false } }, { "envio.estado": "terminado" }] });
  return ok ? { ok: true, lote, total, nombre: nombreClave(b.fase, b.grupo) } : no("conflicto", CAMBIO);
}

async function enviarA(t: Todo, d: Destinatario, lote: string, por: string): Promise<boolean | null> {
  if (t.canal.propio) return t.canal.propio.enviar(d.id, lote, por, t.contexto);
  const inicio = new Date(), antes = t.canal.antes ? await t.canal.antes(d) : {};
  if (!antes) return null;
  if (!(await tomarMensaje({ clave: t.clave, inscripcion: d.id, lote, por, huella: huellaDe(d.para), recordatorio: t.grupo === "rec" || Boolean(t.canal.cadaMs), ...(t.canal.cadaMs ? { cadaMs: t.canal.cadaMs } : {}), ...(d.sobre ? { sobre: d.sobre } : {}) }, inicio, PLAZO_ENVIO_MS))) return null;
  if ("falla" in antes) { await cerrarMensaje(t.clave, d.id, lote, { ok: false, error: antes.falla }, new Date()); return false; }
  const correo = armarCorreo(t.clave, t.contexto.texto, { ...d.datos, ...(t.contexto.fecha ? { "fecha límite": t.contexto.fecha } : {}) }, { ...t.canal.extras?.(d, inicio.getTime()), ...antes, para: d.para });
  const r = await enviarConReintento(correo);
  await cerrarMensaje(t.clave, d.id, lote, r, new Date());
  return r.ok;
}

export type AvanceTanda = { estado: "enviando" | "pausado" | "terminado"; enviados: number; fallidos: number; quedan: number; /** Fallaron muchos seguidos. */ detenido: boolean };
/** Envía la siguiente tanda. La página la pide hasta que no quede nadie. */
export async function siguienteTanda(fuente: Fuente, clave: string, lote: string, ahora = new Date()): Promise<({ ok: true; ocupado: false } & AvanceTanda) | { ok: true; ocupado: true } | Fallo> {
  const b = await buscarFase(clave);
  if (!b) return no("no_encontrado", "Este correo ya no existe. Recarga la página.");
  const doc = await tomarEnvio(b.clave, lote, ahora, PLAZO_TANDA_MS);
  if (!doc) {
    const e = (await leerDoc(b.clave))?.envio;
    // Otra página abierta lo está moviendo: se espera, no es un error.
    if (e?.lote === lote && e.estado === "enviando") return { ok: true, ocupado: true };
    return e?.lote === lote ? { ok: true, ocupado: false, estado: e.estado, enviados: 0, fallidos: 0, quedan: 0, detenido: false } : no("conflicto", "Este envío ya no está en curso.");
  }
  const e = doc.envio!;
  let tanda: TandaHecha | null = null, estado: AvanceTanda["estado"] = "enviando";
  try {
    const t = await reunir(fuente, b, doc, ahora.getTime(), { texto: e.texto, fecha: fechaLimite(b.clave, b.fases) }), bloqueo = bloqueoDe(t);
    if (bloqueo || !t.canal.decidido) { estado = "pausado"; return no("conflicto", bloqueo ? `${bloqueo.titulo}. ${bloqueo.detalle}` : "La fase ya no está confirmada."); }
    let van = 0, enPausa = false;
    const r = await hacerTanda(aQuienes(t, e.quienes, ahora.getTime(), lote), async (d) => {
      if (van++ % REVISAR_PAUSA === 0) enPausa ||= (await leerDoc(b.clave))?.envio?.estado !== "enviando";
      return enviarA(t, d, lote, e.por);
    }, TAMANO_TANDA, () => enPausa);
    if (r.enviados + r.fallidos) tanda = { en: new Date(), enviados: r.enviados, fallidos: r.fallidos };
    estado = r.detenido ? "pausado" : r.quedan ? "enviando" : "terminado";
    return { ok: true, ocupado: false, ...r, estado: enPausa ? "pausado" : estado };
  } finally {
    await soltarEnvio(b.clave, lote, tanda, estado);
  }
}

export async function pausarOReanudar(clave: string, lote: string, accion: "pausar" | "reanudar"): Promise<{ ok: true; nombre: string } | Fallo> {
  const b = await buscarFase(clave);
  if (!b) return no("no_encontrado", "Este correo ya no existe. Recarga la página.");
  if (accion === "pausar") return (await marcarEnvio(b.clave, lote, "enviando", "pausado")) ? { ok: true, nombre: nombreClave(b.fase, b.grupo) } : no("conflicto", "Este envío ya no está en curso. Recarga la página.");
  // «En pausa» también es un envío que nadie mueve hace rato: sigue como «enviando» en la base.
  const ok = (await marcarEnvio(b.clave, lote, "pausado", "enviando")) || (await marcarEnvio(b.clave, lote, "enviando", "enviando"));
  return ok ? { ok: true, nombre: nombreClave(b.fase, b.grupo) } : no("conflicto", "Este envío ya terminó. Recarga la página.");
}

/** De quién es una fila de «No salieron», para corregir su dirección. null: ya salió, o no está en la lista. */
export async function buscarFallido(fuente: Fuente, clave: string, inscripcion: string, ahora = Date.now()): Promise<{ campo: "correo" | "acudienteCorreo"; para: string; radicado: string } | null> {
  const s = await verSeguimiento(fuente, clave, ahora), x = s?.noSalieron.find((y) => y.id === inscripcion && y.editable);
  return s && x ? { campo: s.grupo === "acu" ? "acudienteCorreo" : "correo", para: x.para, radicado: x.radicado } : null;
}
