// «Formulario» del panel: qué se ve y cómo se guarda y publica un cambio. No sabe de HTTP ni de permisos (los exige la ruta).
import "server-only";
import { z } from "zod";
import { faseDe } from "@/shared/config/calendario";
import { programacionDe } from "@/shared/config/convocatoria";
import { entorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { configVigente } from "@/shared/convocatoria/almacen";
import { coleccionBorradores } from "../borradores/repository";
import { leerCiudades } from "../ciudades/almacen";
import { conCiudades } from "../ciudades/modelo";
import { DEFINICIONES } from "../config/paises";
import { txt } from "../config/textos";
import type { Condicion, DefinicionPais } from "../config/tipos";
import { preguntaDe } from "../mostrar";
import { esOpcional, opcionesDe } from "../opciones";
import { coleccion } from "../repository";
import { guardarFormulario, leerFormulario, type Version } from "./almacen";
import { aplicarAjustes, opcionesRetiradas, type Retiradas } from "./aplicar";
import { aplicarAccion, ORIGINALES, porQueNoPublicar, preguntasCon } from "./base";
import { diferencias, type Diferencia } from "./diferencias";
import { AccionFormulario, cuantas, ORDEN_PAISES, SIN_AJUSTES, type Ajustes, type ErroresPregunta, type Pregunta, type Uso } from "./modelo";

/** `version`: la que la persona tenía a la vista. */
export const CuerpoFormulario = z.object({ version: z.number().int().min(0), cambio: AccionFormulario }).strict();
export type CuerpoFormulario = z.infer<typeof CuerpoFormulario>;
/** Criterios activos o no de la fase 1: qué pregunta usa cada uno. Los trae la selección. */
export type Criterios = () => Promise<{ pregunta: string; nombre: string }[]>;

/** Dónde queda guardada cada respuesta. */
const guardadaEn = (id: string): string => (id.startsWith("acudiente") ? `acudiente.${id.slice(9, 10).toLowerCase()}${id.slice(10)}` : /^n\d+$/.test(id) ? `extra.${id}` : id);

async function contarRespuestas(ids: string[]): Promise<Uso["respuestas"]> {
  const filas = await (await coleccion()).aggregate<{ _id: PaisSlug } & Record<string, number>>([
    { $match: { convocatoria: entorno().CONVOCATORIA_ID } },
    { $group: { _id: "$pais", ...Object.fromEntries(ids.map((id) => [id, { $sum: { $cond: [{ $in: [{ $ifNull: [`$${guardadaEn(id)}`, ""] }, ["", []]] }, 0, 1] } }])) } },
  ]).toArray();
  return Object.fromEntries(ids.map((id) => [id, Object.fromEntries(filas.filter((f) => f[id]).map((f) => [f._id, f[id]!]))]));
}

async function leerUso(criterios: Criterios, ajustes: Ajustes[]): Promise<Uso> {
  const ids = [...new Set([...ORIGINALES.map((q) => q.id), ...ajustes.flatMap((a) => a.nuevas.map((q) => q.id))])];
  const [respuestas, lista] = await Promise.all([contarRespuestas(ids), criterios()]);
  const porPregunta: Uso["criterios"] = {};
  for (const k of lista) (porPregunta[k.pregunta] ??= []).push(k.nombre);
  return { respuestas, criterios: porPregunta };
}

// ---------- Lo que se ve ----------
export type CampoPrevia = { id: string; texto: string; ayuda?: string; tipo: Pregunta["tipo"]; opciones: string[]; limites?: { min: number; max: number }; opcional: boolean; condicion?: string };
export type PasoPrevia = { id: string; titulo: string; menores: boolean; campos: CampoPrevia[] };
export type PaisAbierto = { pais: PaisSlug; /** Inscripciones recibidas. */ inscritos: number; /** Con el formulario a medias. */ medias: number };
export type VistaFormulario = {
  version: number; anio: string; preguntas: Pregunta[]; uso: Uso; diferencias: Diferencia[];
  publicada: { en: number; por: string } | null; abiertos: PaisAbierto[]; previa: Record<PaisSlug, PasoPrevia[]>;
};

function previaDe(def: DefinicionPais, preguntas: Pregunta[]): PasoPrevia[] {
  const tr = def.config.trato, porId = new Map(preguntas.map((q) => [q.id, q]));
  const condicion = (id: string): string | undefined => {
    const c: Condicion | undefined = def.condiciones?.[id] ?? porId.get(id)?.si ?? undefined;
    if (!c || c === "siempre") return undefined;
    if (c === "menor") return def.pasos.find((p) => p.id === "acudiente")?.campos.includes(id) ? undefined : "Solo a menores de edad";
    const o = opcionesDe(def, c.campo)?.find((x) => x.id === c.opcion);
    return `Aparece si elige «${o ? txt(o.etiqueta, tr) : c.campo === "ciudad" ? "Mi ciudad no está en la lista" : c.opcion}»`;
  };
  return def.pasos.map((p) => ({
    id: p.id, titulo: txt(p.titulo, tr), menores: p.id === "acudiente",
    campos: p.campos.map((id) => {
      const q = preguntaDe(def, id), limites = id === "promedio" ? def.config.escalaNotas : def.extras?.[id]?.limites, tipo = porId.get(id)?.tipo ?? "texto";
      return {
        id, texto: q.etiqueta, ayuda: q.ayuda, tipo: id === "poblaciones" && def.reglas.poblacionUnica ? "una" : tipo, limites, opcional: esOpcional(def, id), condicion: condicion(id),
        opciones: id === "ciudad" ? def.config.sedes.flatMap((s) => (def.reglas.ubicacion === "lista" ? s.ciudades : [s.nombre, ...s.ciudades])) : (opcionesDe(def, id) ?? []).map((o) => txt(o.etiqueta, tr)),
      };
    }),
  }));
}

async function paisesAbiertos(ahora: number): Promise<PaisAbierto[]> {
  const config = await configVigente(), convocatoria = entorno().CONVOCATORIA_ID;
  const abiertos = PAISES.filter((p) => { const x = programacionDe(p, config); return x && ["abierta", "pausada", "prorroga"].includes(faseDe(x, p, ahora)); });
  return Promise.all(abiertos.map(async (pais) => {
    const [inscritos, medias] = await Promise.all([(await coleccion()).countDocuments({ convocatoria, pais }), (await coleccionBorradores()).countDocuments({ convocatoria, pais, estado: "incompleto" })]);
    return { pais, inscritos, medias };
  }));
}

const publicadaDe = (v: Version[]): Ajustes => v.at(-1)?.ajustes ?? SIN_AJUSTES;

export async function vistaFormulario(criterios: Criterios, ahora = Date.now()): Promise<VistaFormulario> {
  const doc = await leerFormulario(), publicada = publicadaDe(doc.publicadas), borrador = doc.borrador ?? publicada;
  const [uso, abiertos, ciudades] = await Promise.all([leerUso(criterios, [publicada, borrador]), paisesAbiertos(ahora), leerCiudades()]);
  const preguntas = preguntasCon(borrador), v = doc.publicadas.at(-1);
  return {
    version: doc.version, anio: /(\d{4})/.exec(entorno().CONVOCATORIA_ID)?.[1] ?? "", preguntas, uso, abiertos,
    diferencias: diferencias(preguntasCon(publicada), preguntas, (id) => cuantas(uso, id)),
    publicada: v ? { en: v.en.getTime(), por: v.por } : null,
    previa: Object.fromEntries(ORDEN_PAISES.map((p) => [p, previaDe(conCiudades(aplicarAjustes(DEFINICIONES[p], borrador, 0), ciudades), preguntas)])) as VistaFormulario["previa"],
  };
}

// ---------- Cambios ----------
export type ResultadoCambio =
  | { ok: true; aviso: string; cambio: string; publico: boolean }
  | { ok: false; error: "conflicto" }
  | { ok: false; error: "datos_invalidos"; titulo?: string; mensaje: string; errores: ErroresPregunta };

const plural = (n: number) => `${n} ${n === 1 ? "cambio" : "cambios"}`;

export async function cambiarFormulario({ version, cambio }: CuerpoFormulario, actor: { id: string; nombre: string }, criterios: Criterios, ahora = new Date()): Promise<ResultadoCambio> {
  const doc = await leerFormulario();
  if (doc.version !== version) return { ok: false, error: "conflicto" };
  const publicada = publicadaDe(doc.publicadas), borrador = doc.borrador ?? publicada;
  const registro = (texto: string) => ({ en: ahora, por: actor.nombre, usuarioId: actor.id, cambio: texto });
  const conflicto = { ok: false, error: "conflicto" } as const;

  if (cambio.accion === "descartar") {
    if (!doc.borrador) return { ok: true, aviso: "", cambio: "", publico: false };
    const guardo = await guardarFormulario(version, { siguiente: doc.siguiente, borrador: null }, registro("Descartó el borrador"));
    return guardo ? { ok: true, aviso: "Descartaste el borrador. Todo quedó como está publicado.", cambio: "Descartó el borrador", publico: false } : conflicto;
  }

  const uso = await leerUso(criterios, [publicada, borrador]);
  if (cambio.accion === "publicar") {
    const n = diferencias(preguntasCon(publicada), preguntasCon(borrador), () => 0).length;
    if (!n) return { ok: false, error: "datos_invalidos", mensaje: "No hay cambios por publicar.", errores: {} };
    const no = porQueNoPublicar(publicada, borrador, uso);
    if (no) return { ok: false, error: "datos_invalidos", mensaje: no, errores: {} };
    const anterior = doc.publicadas.at(-1), numero = (anterior?.n ?? 0) + 1;
    const campos = [...ORIGINALES.map((q) => q.id), ...borrador.nuevas.map((q) => q.id)].filter((c) => c !== "ciudad" && c !== "tipoDocumento");
    const retiradas = Object.fromEntries(PAISES.map((p) => {
      const base = DEFINICIONES[p];
      return [p, opcionesRetiradas(anterior ? aplicarAjustes(base, anterior.ajustes, anterior.n, anterior.retiradas) : base, aplicarAjustes(base, borrador, numero), campos)];
    })) as Retiradas;
    const texto = `Publicó el formulario: ${plural(n)}`;
    const guardo = await guardarFormulario(version, { siguiente: doc.siguiente, borrador: null }, registro(texto), { n: numero, ajustes: borrador, retiradas, en: ahora, por: actor.nombre, usuarioId: actor.id, cambios: n });
    return guardo ? { ok: true, aviso: `Listo. Publicaste ${plural(n)}.`, cambio: texto, publico: true } : conflicto;
  }

  const r = aplicarAccion(borrador, cambio, uso, publicada, doc.siguiente);
  if (!r.ok) return { ok: false, error: "datos_invalidos", titulo: r.titulo, mensaje: r.mensaje, errores: r.errores };
  if (!r.cambio) return { ok: true, aviso: "", cambio: "", publico: false };
  return (await guardarFormulario(version, { siguiente: r.siguiente, borrador: r.ajustes }, registro(r.cambio))) ? { ok: true, aviso: r.aviso, cambio: r.cambio, publico: false } : conflicto;
}
