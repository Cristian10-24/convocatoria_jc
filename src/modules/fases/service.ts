// Reglas de «Fases»: qué ve el panel y cómo se guarda un cambio. No sabe de HTTP ni de permisos (los exige la ruta).
import "server-only";
import { z } from "zod";
import { AccionFase, aplicar, type ErroresFase, type Fase, porRevisar } from "@/shared/config/fases";
import { programacionDe } from "@/shared/config/convocatoria";
import { PAISES } from "@/shared/config/paises";
import { configVigente } from "@/shared/convocatoria/almacen";
import { guardarFases, leerFases } from "@/shared/convocatoria/fases";

/** `version`: la que la persona tenía a la vista. */
export const CuerpoFases = z.object({ version: z.number().int().min(0), cambio: AccionFase }).strict();
export type CuerpoFases = z.infer<typeof CuerpoFases>;

export type VistaFases = { ahora: number; version: number; fases: Fase[]; revisar: string[] };
export async function vistaFases(ahora = Date.now()): Promise<VistaFases> {
  const [{ version, fases }, config] = await Promise.all([leerFases(), configVigente()]);
  return { ahora, version, fases, revisar: porRevisar(fases, PAISES.map((pais) => ({ pais, programacion: programacionDe(pais, config) })), ahora) };
}

export type ResultadoCambio = { ok: true; aviso: string; cambio: string } | { ok: false; error: "conflicto" } | { ok: false; error: "datos_invalidos"; mensaje: string; errores: ErroresFase };
export async function cambiarFases({ version, cambio }: CuerpoFases, actor: { id: string; nombre: string }, ahora = Date.now()): Promise<ResultadoCambio> {
  const actual = await leerFases();
  if (actual.version !== version) return { ok: false, error: "conflicto" };
  const r = aplicar(actual.fases, cambio, ahora);
  if (!r.ok) return { ok: false, error: "datos_invalidos", mensaje: r.mensaje, errores: r.errores };
  if (!r.cambio) return { ok: true, aviso: "", cambio: "" };
  const guardo = await guardarFases(version, r.fases, { en: new Date(ahora), por: actor.nombre, usuarioId: actor.id, cambio: r.cambio, antes: actual.fases });
  return guardo ? { ok: true, aviso: r.aviso, cambio: r.cambio } : { ok: false, error: "conflicto" };
}
