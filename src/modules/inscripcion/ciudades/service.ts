// «Ciudades» del panel: qué se ve y cómo se guarda un cambio. No sabe de HTTP ni de permisos (los exige la ruta).
import "server-only";
import { z } from "zod";
import { entorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { coleccionBorradores } from "../borradores/repository";
import { DEFINICIONES } from "../config/paises";
import { ORDEN_PAISES } from "../formulario/modelo";
import { coleccion } from "../repository";
import { guardarCiudades, leerConVersion } from "./almacen";
import { AccionCiudad, aplicarCambio, cercanasVisibles, sedesDelCodigo, type Catalogo, type ErroresCiudad } from "./modelo";

/** `version`: la que la persona tenía a la vista. */
export const CuerpoCiudades = z.object({ version: z.number().int().min(0), cambio: AccionCiudad }).strict();
export type CuerpoCiudades = z.infer<typeof CuerpoCiudades>;

export type FilaCiudad = { id: string; pais: PaisSlug; nombre: string; cercanas: string[]; activa: boolean; inscritos: number; /** Tiene inscripciones o formularios sin terminar: no se elimina. */ enUso: boolean };
export type VistaCiudades = { version: number; filas: FilaCiudad[] };

const inicial = (): Catalogo => ({ sedes: ORDEN_PAISES.flatMap((p) => sedesDelCodigo(DEFINICIONES[p])), anteriores: [] });

async function contar(): Promise<{ inscritos: Map<string, number>; usadas: Set<string> }> {
  const convocatoria = entorno().CONVOCATORIA_ID;
  const [grupos, sinTerminar] = await Promise.all([
    (await coleccion()).aggregate<{ _id: string; n: number }>([{ $match: { convocatoria } }, { $group: { _id: "$sede", n: { $sum: 1 } } }]).toArray(),
    (await coleccionBorradores()).distinct("sede", { convocatoria }),
  ]);
  const inscritos = new Map(grupos.map((g) => [g._id, g.n]));
  return { inscritos, usadas: new Set([...inscritos.keys(), ...sinTerminar.filter((s): s is string => Boolean(s))]) };
}

export async function vistaCiudades(): Promise<VistaCiudades> {
  const [{ version, catalogo }, { inscritos, usadas }] = await Promise.all([leerConVersion(), contar()]);
  const filas = (catalogo ?? inicial()).sedes.map((s) => ({ id: s.id, pais: s.pais, nombre: s.nombre, cercanas: cercanasVisibles(s), activa: s.activa, inscritos: inscritos.get(s.id) ?? 0, enUso: usadas.has(s.id) }));
  return { version, filas: filas.sort((a, b) => ORDEN_PAISES.indexOf(a.pais) - ORDEN_PAISES.indexOf(b.pais) || a.nombre.localeCompare(b.nombre, "es")) };
}

export type ResultadoCiudades = { ok: true; aviso: string; cambio: string } | { ok: false; error: "conflicto" } | { ok: false; error: "datos_invalidos"; mensaje: string; errores: ErroresCiudad };

export async function cambiarCiudades({ version, cambio }: CuerpoCiudades, actor: { id: string; nombre: string }, ahora = new Date()): Promise<ResultadoCiudades> {
  const actual = await leerConVersion();
  if (actual.version !== version) return { ok: false, error: "conflicto" };
  const { usadas } = cambio.accion === "eliminar" ? await contar() : { usadas: new Set<string>() };
  const r = aplicarCambio(actual.catalogo ?? inicial(), cambio, (id) => usadas.has(id));
  if (!r.ok) return { ok: false, error: "datos_invalidos", mensaje: r.mensaje, errores: r.errores };
  if (!r.cambio) return { ok: true, aviso: "", cambio: "" };
  const guardo = await guardarCiudades(version, r.catalogo, { en: ahora, por: actor.nombre, usuarioId: actor.id, cambio: r.cambio });
  return guardo ? { ok: true, aviso: r.aviso, cambio: r.cambio } : { ok: false, error: "conflicto" };
}
