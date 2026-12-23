// Subir los resultados de la prueba y las valoraciones de las respuestas: leer columnas, revisar, importar y deshacer. El
// archivo se vuelve a revisar completo al importar y se rechaza si algo cambió desde la revisión que se vio en pantalla.
import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { leerTabla, type Tabla } from "../accesos/archivo";
import { ERROR_ARCHIVO } from "../accesos/config";
import { gente } from "../accesos/service";
import { normalizarNumero } from "../accesos/revision";
import { deshacerUltimaCarga, guardarCarga, leerCargas, type Importacion } from "../cargas";
import { hayClave, huellaUsuario } from "../cifrado";
import type { Actor, Alcance, Personas } from "../tipos";
import { COLUMNAS, OPCIONES, type RelacionArchivo, type RevisionArchivo, type TipoArchivo } from "./archivos";
import { leerAvance } from "./avance";
import { anotarDatos, estaConfirmada } from "./estado";
import { clavePersona, leerCumple, leerPuntaje, plano, revisarResultados, revisarValoraciones, type Contexto } from "./revisar";

const n = (x: number) => new Intl.NumberFormat("es", { useGrouping: "always" }).format(x);

export type FalloArchivo = { ok: false; error: "datos"; mensaje: string } | { ok: false; error: "conflicto" | "confirmada" };
const mal = (mensaje: string): FalloArchivo => ({ ok: false, error: "datos", mensaje });

export const RelacionArchivoZ = z.object({ columnas: z.record(z.string().max(20), z.number().int().min(0).max(100).nullable()), maximo: z.number().positive().max(100_000).optional() });
/** null: la relación sirve para este archivo. */
function errorRelacion(tipo: TipoArchivo, r: RelacionArchivo, ancho: number): string | null {
  const elegidas = COLUMNAS[tipo].map((c) => ({ ...c, i: r.columnas[c.id] ?? null }));
  if (elegidas.some((c) => (c.i === null ? !c.opcional : c.i >= ancho))) return "Revisa las columnas elegidas.";
  const usadas = elegidas.flatMap((c) => (c.i === null ? [] : [c.i]));
  return new Set(usadas).size < usadas.length ? "Cada dato debe salir de una columna distinta." : null;
}

// ---------- Leer ----------

export type Leido = { columnas: string[]; filas: number; sugerida: Record<string, number>; muestra: string[][] | null };
function muestraDe(tipo: TipoArchivo, tabla: Tabla, r: RelacionArchivo): string[][] {
  return tabla.filas.slice(0, 3).map((f) => COLUMNAS[tipo].map(({ id }) => {
    const i = r.columnas[id] ?? null, t = i === null ? "" : (f.celdas[i]?.texto ?? "");
    if (id === "puntaje") { const p = leerPuntaje(t, r.maximo ?? 100); return "valor" in p ? `${String(p.valor).replace(".", ",")} de 100` : p.error; }
    if (id === "cumple") { const c = leerCumple(t); return "valor" in c ? (c.valor ? "Cumple" : "No cumple") : c.error; }
    return t.slice(0, 120) || (id === "motivo" ? "Sin motivo" : "(vacío)");
  }));
}
export async function leerArchivo(tipo: TipoArchivo, datos: Buffer, relacion?: RelacionArchivo): Promise<({ ok: true } & Leido) | FalloArchivo> {
  const t = await leerTabla(datos);
  if (!t.ok) return mal(ERROR_ARCHIVO[t.error]);
  const { columnas, filas } = t.tabla, limpias = columnas.map(plano);
  const sugerida = Object.fromEntries(COLUMNAS[tipo].map((c) => [c.id, limpias.findIndex((x) => c.pista.test(x))]));
  const r = relacion ?? { columnas: Object.fromEntries(Object.entries(sugerida).map(([k, i]) => [k, i < 0 ? null : i])) };
  return { ok: true, columnas, filas: filas.length, sugerida, muestra: errorRelacion(tipo, r, columnas.length) ? null : muestraDe(tipo, t.tabla, r) };
}

// ---------- Revisar ----------

async function contexto(fuente: Personas, alcance: Alcance, tipo: TipoArchivo, tabla: Tabla, columna: number): Promise<Contexto> {
  const { personas, accesos } = await gente(fuente, alcance);
  const claves = new Map<string, Set<string>>();
  const anotar = (clave: string, id: string) => { if (clave) claves.set(clave, (claves.get(clave) ?? new Set()).add(id)); };
  for (const p of personas) for (const t of new Set([p.radicado, p.documento, `${p.tipoDocumento} ${p.documento}`].map(clavePersona))) anotar(t, p.id);
  // La plataforma de la prueba puede devolver el usuario en vez del número de inscripción.
  const usuarios = new Map(tipo === "resultados" && hayClave() ? [...accesos].map(([id, a]) => [a.huellaUsuario, id]) : []);
  const buscar = (t: string) => {
    const ids = new Set(claves.get(clavePersona(t))), porUsuario = usuarios.size ? usuarios.get(huellaUsuario(t)) : undefined;
    return porUsuario ? ids.add(porUsuario) : ids;
  };
  const fuera = tabla.filas.map((f) => f.celdas[columna]?.texto ?? "").filter((t) => t && !buscar(t).size).map(normalizarNumero);
  const existentes = await fuente.existentes([...new Set(fuera)]);
  return { buscar, repetidas: new Set(personas.filter((p) => p.estado === "repetida").map((p) => p.id)), existe: (t) => existentes.has(normalizarNumero(t)) };
}

type Pedido = { datos: Buffer; relacion: RelacionArchivo; opcion: string };
type Preparado = { ok: true; revision: RevisionArchivo; filas: { inscripcion: string }[]; cargas: Importacion[] };
async function preparar(tipo: TipoArchivo, fuente: Personas, alcance: Alcance, { datos, relacion, opcion }: Pedido): Promise<Preparado | FalloArchivo> {
  if (!OPCIONES[tipo].some((o) => o.id === opcion)) return mal("Esa opción no existe.");
  const t = await leerTabla(datos);
  if (!t.ok) return mal(ERROR_ARCHIVO[t.error]);
  const errorCol = errorRelacion(tipo, relacion, t.tabla.columnas.length);
  if (errorCol) return mal(errorCol);
  const [cargas, avance, ctx, confirmada] = await Promise.all([leerCargas(tipo), leerAvance(fuente, alcance), contexto(fuente, alcance, tipo, t.tabla, relacion.columnas.persona!), estaConfirmada()]);
  if (confirmada) return { ok: false, error: "confirmada" };
  const total = t.tabla.filas.length, de = (tipoF: string, l: { tipo: string }[]) => l.filter((f) => f.tipo === tipoF).length;
  let filas: Preparado["filas"], parcial: Omit<RevisionArchivo, "huella" | "total" | "entran">;
  if (tipo === "resultados") {
    const r = revisarResultados(t.tabla, relacion, opcion, ctx);
    const conPuntaje = new Set(avance.filter((a) => a.puntos !== null).map((a) => a.p.id)), cambian = r.entran.filter((e) => conPuntaje.has(e.inscripcion)).length;
    filas = r.entran;
    parcial = {
      cifras: [{ nombre: "Listas para importar", valor: r.entran.length, color: "bien" }], fallas: r.fallas, porDecidir: r.repetidas,
      resumen: [
        ["Resultados que entran", n(r.entran.length)], ...(cambian ? [["Ya tenían puntaje y se reemplaza", n(cambian)] as [string, string]] : []), ["Filas que no entran", n(de("lista", r.fallas) + de("valor", r.fallas))],
        ...(r.repetidas ? [["Personas repetidas en el archivo", `${n(r.repetidas)}. ${OPCIONES.resultados.find((o) => o.id === opcion)!.nombre}`] as [string, string]] : []),
        ["Tendrán resultado de la prueba", `${n(conPuntaje.size + r.entran.length - cambian)} de ${n(avance.length)}`],
      ],
    };
  } else {
    const respondieron = avance.filter((a) => a.respondio !== null);
    const r = revisarValoraciones(t.tabla, relacion, opcion, { ...ctx, respondio: new Set(respondieron.map((a) => a.p.id)), manos: new Map(respondieron.flatMap((a) => (a.valoracion?.via === "mano" ? [[a.p.id, a.valoracion.cumple]] : []))) });
    const si = r.entran.filter((e) => e.cumple).length, sin = new Set(respondieron.filter((a) => !a.valoracion).map((a) => a.p.id));
    for (const e of r.entran) sin.delete(e.inscripcion);
    filas = r.entran;
    parcial = {
      cifras: [{ nombre: "Cumplen", valor: si, color: "bien" }, { nombre: "No cumplen", valor: r.entran.length - si, color: "mal" }], fallas: r.fallas, porDecidir: r.choques,
      resumen: [
        ["Quedan en «Cumple»", n(si)], ["Quedan en «No cumple»", n(r.entran.length - si)], ["Filas que no entran", n(r.fallas.length)],
        ...(r.iguales ? [["Ya revisadas a mano, con el mismo valor", n(r.iguales)] as [string, string]] : []),
        ...(r.choques ? [["Revisadas a mano con otro valor", `${n(r.choques)}, ${opcion === "cambiar" ? "se cambian por lo que dice el archivo" : "se conservan como están"}`] as [string, string]] : []),
        ["Siguen sin revisar", n(sin.size)],
      ],
    };
  }
  const huella = createHash("sha256").update(datos).update(JSON.stringify([tipo, relacion, opcion, cargas[0]?.numero ?? 0, cargas[0]?.estado, filas, parcial.fallas.length])).digest("base64url");
  return { ok: true, filas, cargas, revision: { total, entran: filas.length, huella, ...parcial } };
}

export async function revisarArchivo2(tipo: TipoArchivo, fuente: Personas, alcance: Alcance, pedido: Pedido): Promise<({ ok: true } & RevisionArchivo) | FalloArchivo> {
  const p = await preparar(tipo, fuente, alcance, pedido);
  return p.ok ? { ok: true, ...p.revision } : p;
}

// ---------- Importar y deshacer ----------

export async function importarArchivo2(
  tipo: TipoArchivo, fuente: Personas, alcance: Alcance, actor: Actor, pedido: Pedido & { archivo: string; huella: string }, ahora = new Date(),
): Promise<{ ok: true; id: string; numero: number; personas: number; resumen: [string, string][] } | FalloArchivo> {
  const p = await preparar(tipo, fuente, alcance, pedido);
  if (!p.ok) return p;
  if (p.revision.huella !== pedido.huella) return { ok: false, error: "conflicto" };
  if (!p.filas.length) return mal("Ninguna fila se puede importar.");
  const carga = await guardarCarga(tipo, p.cargas, actor, { archivo: pedido.archivo, fuera: p.revision.fallas.length }, p.filas, ahora);
  if (!carga) return { ok: false, error: "conflicto" };
  if (!(await anotarDatos())) {
    // La fase se confirmó mientras se guardaba: estos datos no contaron y no deben quedar.
    await deshacerUltimaCarga(tipo, actor, carga.id, ahora);
    return { ok: false, error: "confirmada" };
  }
  return { ok: true, ...carga, personas: p.filas.length, resumen: p.revision.resumen };
}

export async function deshacerArchivo2(tipo: TipoArchivo, actor: Actor, id: string, ahora = new Date()): Promise<{ ok: true; importacion: Importacion } | { ok: false; error: "conflicto" | "confirmada" }> {
  // Se anota antes: si alguien está confirmando, o ya no puede confirmar con lo que leyó, o esto se rechaza.
  if (!(await anotarDatos())) return { ok: false, error: "confirmada" };
  const importacion = await deshacerUltimaCarga(tipo, actor, id, ahora);
  if (!importacion) return { ok: false, error: "conflicto" };
  await anotarDatos();
  return { ok: true, importacion };
}
