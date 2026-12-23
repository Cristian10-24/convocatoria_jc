// Embudo del formulario a partir del seguimiento propio (insc_seguimiento): cuántas sesiones abrieron el formulario,
// llegaron a cada paso, lo completaron y terminaron, y qué campos fallan más. Aplica el alcance por país del usuario
// en el servidor (igual que el resto del panel). Sin datos personales: el seguimiento no los guarda.
import "server-only";
import { z } from "zod";
import type { Filter } from "mongodb";
import { entorno } from "@/shared/config/env";
import { PAISES, esPais, type PaisSlug } from "@/shared/config/paises";
import { ZONA_VARIOS_PAISES, ZONAS } from "../config/panel";
import { DEFINICIONES } from "../config/paises";
import { txt } from "../config/textos";
import { IU } from "../config/interfaz";
import { leerFormularios } from "../formulario/leer";
import type { Formularios } from "../formulario/versiones";
import { preguntaDe } from "../mostrar";
import { coleccionSeguimiento, type SesionSeguimiento } from "../seguimiento/repository";
import type { AlcancePanel } from "./filtros";

const vacio = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const opc = <T extends z.ZodType>(e: T) => z.preprocess(vacio, e.optional()).catch(undefined);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export const FiltrosEmbudo = z.object({
  pais: opc(z.enum(PAISES)),
  sede: opc(z.string().regex(/^[a-z0-9_-]{1,40}$/)),
  desde: opc(z.string().regex(FECHA)),
  hasta: opc(z.string().regex(FECHA)),
  campana: opc(z.string().trim().max(100)),
});
export type FiltrosEmbudo = z.infer<typeof FiltrosEmbudo>;

export function leerFiltrosEmbudo(p: Record<string, string | string[] | undefined>): FiltrosEmbudo {
  const plano: Record<string, string | undefined> = {};
  for (const k of Object.keys(FiltrosEmbudo.shape)) {
    const v = p[k];
    plano[k] = Array.isArray(v) ? v[0] : v;
  }
  return FiltrosEmbudo.parse(plano);
}

export type PasoEmbudo = { id: string; nombre: string; llegaron: number; completaron: number; abandono: number };
export type ErrorCampo = { paso: string; pasoNombre: string; campo: string; campoNombre: string; veces: number };
export type Embudo = {
  paises: PaisSlug[];
  abrieron: number;
  iniciadas: number;
  incompletas: number;
  finalizadas: number;
  conversion: number;
  pasos: PasoEmbudo[];
  errores: ErrorCampo[];
  campanas: string[];
};

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

/**
 * Orden y nombre de los pasos (los del formulario + resumen y autorización), con el trato de cada país (en Uruguay
 * "Sobre vos"). Si varios países llaman distinto a un paso, se muestran los nombres juntos.
 */
export function pasosDe(paises: PaisSlug[]): { id: string; nombre: string }[] {
  const nombres = new Map<string, string[]>();
  const poner = (id: string, nombre: string) => {
    const lista = nombres.get(id) ?? [];
    if (!lista.includes(nombre)) lista.push(nombre);
    nombres.set(id, lista);
  };
  for (const p of paises) {
    const def = DEFINICIONES[p];
    const trato = def.config.trato;
    for (const paso of def.pasos) poner(paso.id, txt(paso.corto, trato));
    poner("resumen", txt(IU.resumen.corto, trato));
    poner("autorizacion", txt(IU.autorizacion.corto, trato));
  }
  const orden = [...nombres.keys()].filter((id) => id !== "resumen" && id !== "autorizacion");
  return [...orden, "resumen", "autorizacion"].filter((id) => nombres.has(id)).map((id) => ({ id, nombre: nombres.get(id)!.join(" / ") }));
}

/** Nombre legible de un campo (la etiqueta de la pregunta del primer país consultado), o el id. */
function nombreCampo(paises: PaisSlug[], campo: string, formularios: Formularios): string {
  return formularios.extras.find((q) => q.id === campo)?.texto ?? preguntaDe(DEFINICIONES[paises[0] ?? "uy"], campo).etiqueta;
}

export function filtroEmbudo(alcance: AlcancePanel, f: FiltrosEmbudo): { filtro: Filter<SesionSeguimiento>; paises: PaisSlug[] } {
  const permitidos = alcance.paises.filter(esPais);
  const paises = f.pais ? (permitidos.includes(f.pais) ? [f.pais] : []) : [...permitidos];
  const zona = paises.length === 1 ? ZONAS[paises[0]!] : ZONA_VARIOS_PAISES;
  const filtro: Filter<SesionSeguimiento> = { convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: paises } };
  if (f.sede) filtro.sede = f.sede;
  if (f.campana) filtro["utm.campaign"] = f.campana;
  if (f.desde || f.hasta) {
    filtro.creadoEn = {
      ...(f.desde ? { $gte: new Date(`${f.desde}T00:00:00${zona.desfase}`) } : {}),
      ...(f.hasta ? { $lte: new Date(`${f.hasta}T23:59:59.999${zona.desfase}`) } : {}),
    };
  }
  return { filtro, paises };
}

export async function embudo(alcance: AlcancePanel, f: FiltrosEmbudo): Promise<Embudo> {
  const { filtro, paises } = filtroEmbudo(alcance, f);
  const col = await coleccionSeguimiento();
  type Fila = { _id: string; n: number };
  const [r] = await col
    .aggregate<{ totales: { abrieron: number; iniciadas: number; finalizadas: number }[]; conDatos: { _id: PaisSlug }[]; vistos: Fila[]; completados: Fila[]; errores: { _id: { paso: string; campo: string }; n: number }[] }>([
      { $match: filtro },
      {
        $facet: {
          totales: [
            {
              $group: {
                _id: null,
                abrieron: { $sum: 1 },
                iniciadas: { $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ["$pasosCompletados", []] } }, 0] }, 1, 0] } },
                finalizadas: { $sum: { $cond: ["$finalizada", 1, 0] } },
              },
            },
          ],
          conDatos: [{ $group: { _id: "$pais" } }],
          vistos: [{ $unwind: "$pasosVistos" }, { $group: { _id: "$pasosVistos", n: { $sum: 1 } } }],
          completados: [{ $unwind: "$pasosCompletados" }, { $group: { _id: "$pasosCompletados", n: { $sum: 1 } } }],
          errores: [
            { $project: { e: { $objectToArray: { $ifNull: ["$errores", {}] } } } },
            { $unwind: "$e" },
            { $project: { paso: "$e.k", c: { $objectToArray: "$e.v" } } },
            { $unwind: "$c" },
            { $group: { _id: { paso: "$paso", campo: "$c.k" }, n: { $sum: "$c.v" } } },
            { $sort: { n: -1 } },
            { $limit: 25 },
          ],
        },
      },
    ])
    .toArray();
  const campanas = (await col.distinct("utm.campaign", { convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: paises } })).filter((c): c is string => typeof c === "string").sort();

  const formularios = await leerFormularios();
  const t = r?.totales[0] ?? { abrieron: 0, iniciadas: 0, finalizadas: 0 };
  const mapa = (xs: Fila[] = []) => new Map(xs.map((x) => [x._id, x.n]));
  const vistos = mapa(r?.vistos);
  const completados = mapa(r?.completados);
  // Los nombres salen de los países que tienen sesiones en la consulta (si no hay ninguna, de los consultados).
  const conDatos = paises.filter((p) => r?.conDatos.some((x) => x._id === p));
  const nombres = pasosDe(conDatos.length ? conDatos : paises);
  const pasos = nombres
    .map(({ id, nombre }) => {
      const llegaron = vistos.get(id) ?? 0;
      const completaron = completados.get(id) ?? 0;
      return { id, nombre, llegaron, completaron, abandono: pct(Math.max(0, llegaron - completaron), llegaron) };
    })
    .filter((p) => p.llegaron > 0 || p.completaron > 0);
  const nombrePaso = new Map(nombres.map((n) => [n.id, n.nombre]));
  return {
    paises,
    abrieron: t.abrieron,
    iniciadas: t.iniciadas,
    incompletas: Math.max(0, t.iniciadas - t.finalizadas),
    finalizadas: t.finalizadas,
    conversion: pct(t.finalizadas, t.abrieron),
    pasos,
    errores: (r?.errores ?? []).map((e) => ({ paso: e._id.paso, pasoNombre: nombrePaso.get(e._id.paso) ?? e._id.paso, campo: e._id.campo, campoNombre: nombreCampo(conDatos.length ? conDatos : paises, e._id.campo, formularios), veces: e.n })),
    campanas,
  };
}
