// Filtros de la lista de inscripciones incompletas, leídos de la URL. Un valor raro se ignora.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";
import type { FiltrosIncompletas } from "./service";

const vacio = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const opc = <T extends z.ZodType>(e: T) => z.preprocess(vacio, e.optional()).catch(undefined);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const Esquema = z.object({
  pais: opc(z.enum(PAISES)),
  sede: opc(z.string().regex(/^[a-z0-9_-]{1,40}$/)),
  campana: opc(z.string().trim().max(100)),
  desde: opc(z.string().regex(FECHA)),
  hasta: opc(z.string().regex(FECHA)),
  vista: opc(z.enum(["todas", "pendientes"])),
});

export function leerFiltrosIncompletas(p: Record<string, string | string[] | undefined>): FiltrosIncompletas {
  const plano: Record<string, string | undefined> = {};
  for (const k of Object.keys(Esquema.shape)) {
    const v = p[k];
    plano[k] = Array.isArray(v) ? v[0] : v;
  }
  const f = Esquema.parse(plano);
  return { pais: f.pais, sede: f.sede, campana: f.campana, desde: f.desde, hasta: f.hasta, pendientes: f.vista === "pendientes" };
}
