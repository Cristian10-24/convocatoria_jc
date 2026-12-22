// Accesos a la prueba de la fase 2: quién tiene, la lista para descargar, la carga del archivo y ver un acceso.
import "server-only";
import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { entorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { cifrarAcceso, descifrarAcceso, hayClave, huellaUsuario, type Credenciales } from "../cifrado";
import { enFase, estaEnFase } from "../participantes";
import type { Actor, Alcance, Persona, Personas } from "../tipos";
import { leerTabla, relacionSugerida } from "./archivo";
import { enlaceValido, ERROR_ARCHIVO, TAM_PAGINA_ACCESOS, type EstadoAcceso } from "./config";
import type { FiltrosAccesos } from "./filtros";
import { buscarAcceso, descartarImportacion, deshacerImportacion, guardarDescarga, guardarImportacion, leerImportaciones, ultimaDescarga, vigentes, type Importacion } from "./repository";
import { normalizarNumero, revisar, type Contexto, type Problema, type Relacion, type Revision } from "./revision";

type PersonaConAcceso = Persona & { estado: EstadoAcceso; tiene: boolean; comparte: boolean };

const atadura = (inscripcion: string) => `${entorno().CONVOCATORIA_ID}:${inscripcion}`;
const comparar = new Intl.Collator("es").compare;
const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

async function gente(fuente: Personas, alcance: Alcance) {
  const [ids, importaciones] = await Promise.all([enFase(2), leerImportaciones()]);
  const [todas, repetidas, accesos] = await Promise.all([fuente.porIds(ids), fuente.repetidas(ids), vigentes(importaciones)]);
  const porCorreo = new Map<string, number>();
  for (const p of todas) if (!repetidas.has(p.id)) porCorreo.set(p.correo.toLowerCase(), (porCorreo.get(p.correo.toLowerCase()) ?? 0) + 1);
  const personas: PersonaConAcceso[] = todas
    .filter((p) => alcance.paises.includes(p.pais))
    .map((p) => {
      const repetida = repetidas.has(p.id), tiene = accesos.has(p.id);
      return { ...p, tiene, comparte: !repetida && porCorreo.get(p.correo.toLowerCase())! > 1, estado: repetida ? "repetida" as const : tiene ? "con" as const : "sin" as const };
    })
    .sort((a, b) => comparar(a.pais, b.pais) || comparar(a.ciudad, b.ciudad) || comparar(a.apellidos, b.apellidos) || comparar(a.nombres, b.nombres) || comparar(a.radicado, b.radicado));
  return { personas, importaciones, accesos };
}

// ---------- Lista ----------

export type FilaAcceso = { id: string; radicado: string; nombre: string; pais: PaisSlug; ciudad: string; estado: EstadoAcceso; tiene: boolean; comparte: boolean };
export type Carga = { id: string; archivo: string; personas: number; por: string; en: number };

export async function listarAccesos(fuente: Personas, alcance: Alcance, f: FiltrosAccesos) {
  const [{ personas, importaciones }, descarga] = await Promise.all([gente(fuente, alcance), ultimaDescarga()]);
  const cifras: Record<EstadoAcceso, number> = { con: 0, sin: 0, repetida: 0 };
  for (const p of personas) cifras[p.estado]++;
  const palabras = plano(f.q ?? "").split(/\s+/).filter(Boolean);
  const filtradas = personas.filter((p) =>
    (!f.acceso || p.estado === f.acceso) && (!f.pais || p.pais === f.pais) && (!f.ciudad || p.ciudad === f.ciudad) && (!f.correo || p.comparte) &&
    (!palabras.length || palabras.every((w) => plano(`${p.nombres} ${p.apellidos} ${p.radicado}`).includes(w))));
  const paginas = Math.max(1, Math.ceil(filtradas.length / TAM_PAGINA_ACCESOS));
  const pagina = Math.min(f.pagina, paginas);
  const ultima = importaciones.find((i) => i.estado === "aplicada");
  return {
    filas: filtradas.slice((pagina - 1) * TAM_PAGINA_ACCESOS, pagina * TAM_PAGINA_ACCESOS).map((p): FilaAcceso =>
      ({ id: p.id, radicado: p.radicado, nombre: `${p.nombres} ${p.apellidos}`.trim(), pais: p.pais, ciudad: p.ciudad, estado: p.estado, tiene: p.tiene, comparte: p.comparte })),
    total: filtradas.length, enFase: personas.length, pagina, paginas, cifras,
    comparten: personas.filter((p) => p.comparte).length,
    ciudades: [...new Map(personas.map((p) => [`${p.pais}|${p.ciudad}`, { id: p.ciudad, nombre: p.ciudad, grupo: p.pais }])).values()],
    ultima: ultima ? { id: ultima._id.toHexString(), archivo: ultima.archivo, personas: ultima.personas, por: ultima.por, en: ultima.creadoEn.getTime() } satisfies Carga : null,
    descarga: descarga ? { personas: descarga.personas, por: descarga.por, en: descarga.creadoEn.getTime() } : null,
    configurada: hayClave(),
  };
}

// ---------- Descarga ----------

export async function personasParaLista(fuente: Personas, alcance: Alcance, quienes: "sin" | "todas"): Promise<Persona[]> {
  const { personas } = await gente(fuente, alcance);
  return personas.filter((p) => p.estado === "sin" || (quienes === "todas" && p.estado === "con"));
}
export const registrarDescarga = guardarDescarga;

// ---------- Carga del archivo ----------

const columna = z.number().int().min(0).max(100);
export const RelacionZ = z
  .object({ numero: columna, usuario: columna, clave: columna, enlace: columna.nullable(), url: z.string().trim().max(500).optional() })
  .refine((r) => { const c = [r.numero, r.usuario, r.clave, ...(r.enlace === null ? [] : [r.enlace])]; return new Set(c).size === c.length; }, "Cada dato debe salir de una columna distinta.")
  .refine((r) => r.enlace !== null || enlaceValido(r.url ?? ""), "El enlace debe empezar por https://");

export type Muestra = { numero: string; usuario: string; clave: string; enlace: string }[];
export type Resumen = Omit<Revision, "correctas"> & { correctas: number; seguiranSin: number; huella: string };
type FalloCarga = { ok: false; error: "archivo"; mensaje: string } | { ok: false; error: "columnas" | "sin_clave" | "conflicto" | "nada" };

/** Títulos de las columnas, relación sugerida y primeras filas. La contraseña nunca se devuelve. */
export async function leerColumnas(datos: Buffer, relacion?: Relacion) {
  const t = await leerTabla(datos);
  if (!t.ok) return { ok: false as const, error: "archivo" as const, mensaje: ERROR_ARCHIVO[t.error] };
  const { columnas, filas } = t.tabla;
  const sugerida = relacionSugerida(columnas);
  const r = relacion ?? sugerida;
  const ver = (f: (typeof filas)[number], i: number | null) => (i === null ? (relacion?.url ?? "") : (f.celdas[i]?.texto.slice(0, 120) ?? ""));
  const muestra: Muestra = filas.slice(0, 3).map((f) => ({ numero: ver(f, r.numero), usuario: ver(f, r.usuario), clave: ver(f, r.clave) ? "••••••••" : "", enlace: ver(f, r.enlace) }));
  return { ok: true as const, columnas, filas: filas.length, sugerida, muestra };
}

/** Una importación que sigue «preparando» después de esto se detuvo a la mitad: la función dura máximo un minuto. */
const MS_A_MEDIAS = 5 * 60_000;

async function preparar(fuente: Personas, alcance: Alcance, datos: Buffer, relacion: Relacion, ya: "dejar" | "cambiar") {
  if (!hayClave()) return { ok: false as const, error: "sin_clave" as const };
  const t = await leerTabla(datos);
  if (!t.ok) return { ok: false as const, error: "archivo" as const, mensaje: ERROR_ARCHIVO[t.error] };
  if ([relacion.numero, relacion.usuario, relacion.clave, relacion.enlace ?? 0].some((i) => i >= t.tabla.columnas.length)) return { ok: false as const, error: "columnas" as const };
  const { personas, importaciones, accesos } = await gente(fuente, alcance);
  const fuera = [...new Set(t.tabla.filas.map((f) => normalizarNumero(f.celdas[relacion.numero]?.texto ?? "")).filter(Boolean))];
  const porNumero = new Map(personas.map((p) => [p.radicado, { id: p.id, repetida: p.estado === "repetida" }]));
  const duenos = new Map([...accesos].map(([id, a]) => [a.huellaUsuario, id]));
  const ctx: Contexto = { personas: porNumero, existentes: await fuente.existentes(fuera.filter((n) => !porNumero.has(n))), conAcceso: new Set(accesos.keys()), duenoDe: (u) => duenos.get(huellaUsuario(u)) };
  const revision = revisar(t.tabla, relacion, ya, ctx);
  // Lo que se confirma debe ser lo que se revisó: mismo archivo, mismas opciones, mismas personas y ninguna carga en medio.
  const huella = createHash("sha256").update(datos).update(JSON.stringify([relacion, ya, importaciones[0]?.numero ?? 0, importaciones[0]?.estado, revision.correctas.map((c) => c.id), revision.problemas.length])).digest("base64url");
  const nuevas = revision.correctas.length - revision.cambian;
  return { ok: true as const, revision, importaciones, huella, seguiranSin: personas.filter((p) => p.estado === "sin").length - nuevas };
}

export async function revisarArchivo(fuente: Personas, alcance: Alcance, datos: Buffer, relacion: Relacion, ya: "dejar" | "cambiar"): Promise<({ ok: true } & Resumen) | FalloCarga> {
  const p = await preparar(fuente, alcance, datos, relacion, ya);
  if (!p.ok) return p;
  return { ok: true, ...p.revision, correctas: p.revision.correctas.length, seguiranSin: p.seguiranSin, huella: p.huella };
}

export async function importarArchivo(
  fuente: Personas, alcance: Alcance, actor: Actor,
  entrada: { datos: Buffer; archivo: string; relacion: Relacion; ya: "dejar" | "cambiar"; huella: string }, ahora = new Date(),
): Promise<{ ok: true; id: string; personas: number; seguiranSin: number; numero: number } | FalloCarga> {
  const p = await preparar(fuente, alcance, entrada.datos, entrada.relacion, entrada.ya);
  if (!p.ok) return p;
  if (p.huella !== entrada.huella) return { ok: false, error: "conflicto" };
  const { correctas, problemas } = p.revision;
  if (!correctas.length) return { ok: false, error: "nada" };
  const aMedias = p.importaciones.filter((i) => i.estado === "preparando");
  if (aMedias.some((i) => ahora.getTime() - i.creadoEn.getTime() < MS_A_MEDIAS)) return { ok: false, error: "conflicto" };
  for (const i of aMedias) await descartarImportacion(i._id);
  const numero = (p.importaciones[0]?.numero ?? 0) + 1;
  const id = await guardarImportacion(
    { numero, archivo: entrada.archivo.replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, 120) || "archivo", fuera: problemas.length, por: actor.nombre, usuarioId: actor.id, creadoEn: ahora },
    correctas.map((c) => ({ inscripcion: c.id, cifrado: cifrarAcceso(c, atadura(c.id)), huellaUsuario: huellaUsuario(c.usuario) })),
  );
  return id ? { ok: true, id, personas: correctas.length, seguiranSin: p.seguiranSin, numero } : { ok: false, error: "conflicto" };
}

/** Deshace la última importación aplicada. `id` es la que la persona vio en pantalla. */
export async function deshacerUltima(actor: Actor, id: string, ahora = new Date()): Promise<{ ok: true; importacion: Importacion } | { ok: false; error: "conflicto" }> {
  const ultima = (await leerImportaciones()).find((i) => i.estado === "aplicada");
  if (!ultima || ultima._id.toHexString() !== id || !(await deshacerImportacion(ultima._id, actor, ahora))) return { ok: false, error: "conflicto" };
  return { ok: true, importacion: ultima };
}

// ---------- Acceso de una persona ----------

/**
 * Usuario, contraseña y enlace de una persona. `registrar` deja constancia antes de abrirlos: si no se puede registrar, no
 * se muestran. null: no está en la fase 2, no tiene acceso o es de un país que quien consulta no ve.
 */
export async function verAcceso(fuente: Personas, alcance: Alcance, inscripcion: string, registrar: (radicado: string) => Promise<void>): Promise<Credenciales | null> {
  if (!ObjectId.isValid(inscripcion) || inscripcion.length !== 24 || !(await estaEnFase(inscripcion, 2))) return null;
  const [persona] = await fuente.porIds([inscripcion]);
  if (!persona || !alcance.paises.includes(persona.pais)) return null;
  const vigente = (await vigentes(await leerImportaciones())).get(inscripcion);
  const acceso = vigente && (await buscarAcceso(vigente.importacion, inscripcion));
  if (!acceso) return null;
  await registrar(persona.radicado);
  return descifrarAcceso(acceso.cifrado, atadura(inscripcion));
}

export type { Problema, Relacion };
