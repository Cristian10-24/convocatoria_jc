// «Formulario» del panel: qué se puede cambiar de cada pregunta y con qué reglas. Funciones puras: la pantalla avisa con las
// mismas que el servidor vuelve a aplicar.
// Lo que se guarda son solo los cambios sobre el formulario del código (`Ajustes`). Sin cambios, el formulario es el del código.
import { z } from "zod";
import { NOMBRE_PAIS, PAISES, type PaisSlug } from "@/shared/config/paises";
import { CAMPOS_SENSIBLES } from "../config/panel";
import { PREFIERO_NO } from "../config/preguntas";
import type { IdPaso, TipoExtra } from "../config/tipos";
import { ID_EXTRA, MAX_OPCIONES } from "../schema";

/** Orden en que el panel nombra los países. */
export const ORDEN_PAISES: readonly PaisSlug[] = ["col", "ecu", "pan", "uy"];
export const PASOS_FORM = ["ubicacion", "personales", "acudiente", "estudios", "perfil", "sociodemograficos", "cierre"] as const satisfies readonly IdPaso[];
export const NOMBRE_PASO: Record<IdPaso, string> = {
  ubicacion: "Ubicación", personales: "Datos personales", acudiente: "Acudiente", estudios: "Estudios", perfil: "Perfil", sociodemograficos: "Datos sociodemográficos", cierre: "Último paso",
};
export const TIPOS = ["texto", "numero", "fecha", "una", "varias"] as const satisfies readonly TipoExtra[];
export const NOMBRE_TIPO: Record<TipoExtra, string> = { texto: "Texto", numero: "Número", fecha: "Fecha", una: "Una opción", varias: "Varias opciones" };
export const llevaOpciones = (t: TipoExtra) => t === "una" || t === "varias";
export const MAX_NUEVAS = 40;

// ---------- Lo que se guarda ----------
const Op = z.object({ id: z.string().max(20), texto: z.string().trim().max(150) }).strict();
export type Op = z.infer<typeof Op>;
const porPais = <T extends z.ZodType>(t: T) => z.partialRecord(z.enum(PAISES), t);
const Opciones = z.union([z.array(Op).max(MAX_OPCIONES), porPais(z.array(Op).max(MAX_OPCIONES))]);
/** Una lista igual para todos o una por país. */
export type Opciones = z.infer<typeof Opciones>;
const Condicion = z.union([z.literal("menor"), z.object({ campo: z.string().max(40), opcion: z.string().max(20) }).strict()]).nullable();
const Limites = porPais(z.object({ min: z.number().min(0).max(1e6), max: z.number().min(0).max(1e6) }).strict()).nullable();

/** Lo que se edita de una pregunta. `si` nulo: se muestra siempre. */
export const Campos = z.object({
  texto: z.string().trim().max(200),
  /** Versión de «vos» para Uruguay. Vacía: se usa `texto`. */
  vos: z.string().trim().max(200),
  ayuda: z.string().trim().max(300),
  /** Ayuda en Uruguay. Vacía: sin ayuda. */
  ayudaVos: z.string().trim().max(300),
  paso: z.enum(PASOS_FORM),
  tipo: z.enum(TIPOS),
  opciones: Opciones,
  limites: Limites,
  paises: z.array(z.enum(PAISES)).max(PAISES.length),
  si: Condicion,
  obligatoria: z.boolean(),
}).strict();
export type Campos = z.infer<typeof Campos>;

const Cambio = Campos.partial().extend({ oculta: z.boolean().optional(), eliminada: z.boolean().optional() }).strict();
export type Cambio = z.infer<typeof Cambio>;
const Nueva = Campos.extend({ id: z.string().regex(ID_EXTRA), oculta: z.boolean() }).strict();
export const Ajustes = z.object({
  /** Por pregunta del código, solo lo que cambió. */
  cambios: z.record(z.string(), Cambio),
  nuevas: z.array(Nueva).max(MAX_NUEVAS),
  /** Orden de las preguntas, solo de los pasos en que se movió alguna. */
  orden: z.partialRecord(z.enum(PASOS_FORM), z.array(z.string())),
}).strict();
export type Ajustes = z.infer<typeof Ajustes>;
export const SIN_AJUSTES: Ajustes = { cambios: {}, nuevas: [], orden: {} };
export const sinCambios = (a: Ajustes): boolean => !Object.keys(a.cambios).length && !a.nuevas.length && !Object.keys(a.orden).length;

// ---------- Lo que ve el panel ----------
export type Pregunta = Campos & {
  id: string;
  oculta: boolean;
  /** Es del código, no se creó en el panel. */
  original: boolean;
  /** Por qué el sistema la necesita: solo se le cambian el texto y la ayuda. */
  fija?: string;
  /** No se edita aquí. */
  bloqueada?: string;
  /** Por qué no se tocan sus opciones. */
  opcionesFijas?: string;
  /** Aclaraciones: algo que hoy cambia de un país a otro. */
  notas?: string[];
};

export const sensible = (id: string): boolean => (CAMPOS_SENSIBLES as readonly string[]).includes(id);
export const opcionesEn = (q: Pick<Campos, "opciones">, pais: PaisSlug): Op[] => (Array.isArray(q.opciones) ? q.opciones : q.opciones[pais] ?? []);
/** Las opciones de todos sus países, sin repetir. */
export function todasLasOpciones(q: Pick<Campos, "opciones" | "paises">): Op[] {
  const m = new Map<string, Op>();
  for (const p of q.paises) for (const o of opcionesEn(q, p)) if (!m.has(o.id)) m.set(o.id, o);
  return [...m.values()];
}
export const paisesTexto = (p: readonly PaisSlug[]): string => (p.length === PAISES.length ? "Todos" : ORDEN_PAISES.filter((x) => p.includes(x)).map((x) => NOMBRE_PAIS[x]).join(", "));
export function condicionTexto(q: Pick<Campos, "si">, lista: readonly Pregunta[]): string {
  if (!q.si) return "Siempre";
  if (q.si === "menor") return "Solo a menores de edad";
  const { campo, opcion } = q.si, d = lista.find((x) => x.id === campo);
  return `Si en «${d?.texto ?? campo}» elige «${d ? todasLasOpciones({ ...d, paises: [...PAISES] }).find((o) => o.id === opcion)?.texto ?? opcion : opcion}»`;
}
export function limitesTexto(q: Pick<Campos, "tipo" | "limites" | "paises">): string {
  if (q.tipo !== "numero" || !q.limites) return "Cualquier número";
  const grupos = new Map<string, PaisSlug[]>();
  for (const p of ORDEN_PAISES) {
    const l = q.paises.includes(p) && q.limites[p];
    if (l) grupos.set(`De ${l.min} a ${l.max}`, [...(grupos.get(`De ${l.min} a ${l.max}`) ?? []), p]);
  }
  return grupos.size === 1 ? [...grupos.keys()][0]! : [...grupos].map(([t, p]) => `${t} en ${paisesTexto(p)}`).join(". ");
}
/** Preguntas a la vista que se muestran según la respuesta de esta. */
export const dependientes = (lista: readonly Pregunta[], id: string): Pregunta[] => lista.filter((q) => q.si && q.si !== "menor" && q.si.campo === id && !q.oculta);

// ---------- Reglas ----------
/** Lo que se sabe de cada pregunta fuera del formulario. */
export type Uso = {
  /** Personas que ya la respondieron, por país. */
  respuestas: Record<string, Partial<Record<PaisSlug, number>>>;
  /** Criterios de la fase 1 que la usan, por su nombre. */
  criterios: Record<string, string[]>;
};
export const cuantas = (uso: Uso, id: string): number => Object.values(uso.respuestas[id] ?? {}).reduce((a, n) => a + n, 0);

export type ErroresPregunta = Partial<Record<"texto" | "paso" | "tipo" | "opciones" | "limites" | "paises" | "si", string>>;

/** Revisa una pregunta como quedaría. `lista`: todas las del borrador. `antes`: como está, si ya existe. */
export function erroresPregunta(q: Campos & { id: string }, lista: readonly Pregunta[], antes: Pregunta | undefined, uso: Uso): ErroresPregunta {
  const e: ErroresPregunta = {};
  if (!q.texto) e.texto = "Escribe la pregunta.";
  if (antes?.bloqueada) e.texto = antes.bloqueada;
  if (antes?.fija) return e;
  if (!q.paises.length) e.paises = "Elige al menos un país.";
  if (antes && q.tipo !== antes.tipo) {
    if (antes.original) e.tipo = "El sistema ya usa esta respuesta: su tipo no cambia.";
    else if (cuantas(uso, q.id)) e.tipo = "Ya hay respuestas: su tipo no cambia.";
  }
  if (q.paso === "ubicacion" && antes?.paso !== "ubicacion") e.paso = "El paso Ubicación solo lleva la ciudad.";
  if (sensible(q.id) && q.paso !== "sociodemograficos") e.paso = "Es un dato sensible: se queda en Datos sociodemográficos, donde se explica cómo se cuida.";
  if (q.paso === "acudiente" && q.si !== "menor") e.si = "Ese paso solo lo ven los menores de edad.";

  if (llevaOpciones(q.tipo) && !antes?.opcionesFijas) {
    for (const p of Array.isArray(q.opciones) ? q.paises.slice(0, 1) : ORDEN_PAISES.filter((x) => q.paises.includes(x))) {
      const lista = opcionesEn(q, p), donde = Array.isArray(q.opciones) ? "" : ` en ${NOMBRE_PAIS[p]}`, textos = lista.map((o) => o.texto.toLocaleLowerCase("es"));
      if (lista.length < 2) e.opciones ??= `Escribe al menos dos opciones${donde}.`;
      else if (textos.some((t) => !t)) e.opciones ??= `Hay opciones sin texto${donde}.`;
      else if (new Set(textos).size < textos.length) e.opciones ??= `Hay opciones repetidas${donde}.`;
      const era = antes && opcionesEn(antes, p).find((o) => o.id === PREFIERO_NO.id);
      if (sensible(q.id) && era && lista.find((o) => o.id === PREFIERO_NO.id)?.texto !== era.texto) e.opciones ??= `«${era.texto}» no se quita ni se cambia${donde}: la autorización de datos la ofrece.`;
    }
  }

  if (q.tipo === "numero") {
    if (q.id === "promedio" && !q.limites) e.limites = "La nota necesita la escala de cada país.";
    if (q.id === "anioEgreso" && q.limites) e.limites = "El año ya se revisa solo.";
    if (q.limites) {
      for (const p of ORDEN_PAISES.filter((x) => q.paises.includes(x))) {
        const l = q.limites[p], era = antes?.limites?.[p], n = uso.respuestas[q.id]?.[p] ?? 0;
        if (!l) e.limites ??= `Escribe los dos valores en ${NOMBRE_PAIS[p]}.`;
        else if (l.max <= l.min) e.limites ??= `En ${NOMBRE_PAIS[p]}, el segundo valor debe ser mayor que el primero.`;
        else if (q.id === "promedio" && l.max > 100) e.limites ??= `En ${NOMBRE_PAIS[p]}, la nota más alta no puede pasar de 100.`;
        else if (q.id === "promedio" && n && era && (era.min !== l.min || era.max !== l.max)) e.limites ??= `En ${NOMBRE_PAIS[p]} ya hay ${n} ${n === 1 ? "nota" : "notas"} en la escala de ${era.min} a ${era.max}: cambiarla las dejaría mal comparadas.`;
      }
    }
  }

  if (q.si && q.si !== "menor") {
    const { campo, opcion } = q.si, d = lista.find((x) => x.id === campo), igual = JSON.stringify(q.si) === JSON.stringify(antes?.si);
    if (!d || !opcion || d.id === q.id || !llevaOpciones(d.tipo)) e.si = "Elige la pregunta y la respuesta.";
    else if (d.oculta) e.si = `«${d.texto}» está oculta: nadie podría responderla.`;
    else if (!igual && !todasLasOpciones(d).some((o) => o.id === opcion)) e.si = "Elige la pregunta y la respuesta.";
    else if (PASOS_FORM.indexOf(d.paso) > PASOS_FORM.indexOf(q.paso)) e.si = `«${d.texto}» se responde en un paso posterior.`;
    else if (q.paises.some((p) => !d.paises.includes(p))) e.si = `«${d.texto}» no se pregunta en ${paisesTexto(q.paises.filter((p) => !d.paises.includes(p)))}.`;
    else if (enCirculo(q, lista)) e.si = "Las dos preguntas dependerían una de la otra.";
  }
  // Lo que cambia aquí no puede dejar sin sentido a las que dependen de esta.
  for (const h of dependientes(lista, q.id)) {
    if (h.si === "menor" || !h.si) continue;
    if (!llevaOpciones(q.tipo)) e.tipo ??= `«${h.texto}» depende de sus opciones.`;
    else if (PASOS_FORM.indexOf(q.paso) > PASOS_FORM.indexOf(h.paso)) e.paso ??= `«${h.texto}» depende de ella y está en un paso anterior.`;
    else if (h.paises.some((p) => !q.paises.includes(p))) e.paises ??= `«${h.texto}» depende de ella en ${paisesTexto(h.paises.filter((p) => !q.paises.includes(p)))}.`;
  }
  return e;
}
function enCirculo(q: Campos & { id: string }, lista: readonly Pregunta[]): boolean {
  let si = q.si;
  for (let i = 0; si && si !== "menor" && i <= lista.length; i++) {
    const { campo } = si;
    if (campo === q.id) return true;
    si = lista.find((x) => x.id === campo)?.si ?? null;
  }
  return false;
}

/** Por qué no se puede ocultar, o null. */
export function porQueNoOcultar(q: Pregunta, uso: Uso): { titulo: string; texto: string } | null {
  const c = uso.criterios[q.id];
  if (c?.length) return { titulo: "Primero cambia el criterio", texto: `«${q.texto}» se usa en la fase 1, en ${c.length === 1 ? "el criterio" : "los criterios"} ${c.map((x) => `«${x}»`).join(", ")}. Si la ocultas, no podríamos calificar a quienes se inscriban después. Quita ese criterio en Selección, Fase 1, y vuelve aquí.` };
  return q.fija ? { titulo: "No puedes ocultar esta pregunta", texto: q.fija } : null;
}
/** Por qué no se puede eliminar, o null. `ocultable`: en su lugar se puede ocultar. */
export function porQueNoEliminar(q: Pregunta, uso: Uso): { titulo: string; texto: string; ocultable?: boolean } | null {
  if (q.fija) return { titulo: "No puedes eliminar esta pregunta", texto: q.fija };
  const n = cuantas(uso, q.id), criterio = Boolean(uso.criterios[q.id]?.length);
  if (n) {
    const ocultable = !criterio && !q.oculta;
    return {
      titulo: "Esta pregunta no se puede eliminar", ocultable,
      texto: `${n.toLocaleString("es")} ${n === 1 ? "persona ya la respondió" : "personas ya la respondieron"} y sus respuestas se perderían.${ocultable ? " Puedes ocultarla: nadie nuevo la verá y las respuestas se conservan." : criterio ? " También se usa en la fase 1." : " Ya está oculta: nadie nuevo la ve."}`,
    };
  }
  return criterio ? porQueNoOcultar(q, uso) : null;
}

// ---------- Acciones ----------
export const AccionFormulario = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("agregar"), pregunta: Campos }).strict(),
  z.object({ accion: z.literal("editar"), id: z.string().max(40), pregunta: Campos }).strict(),
  /** `puesto`: lugar dentro de su paso, desde 0. */
  z.object({ accion: z.literal("mover"), id: z.string().max(40), puesto: z.number().int().min(0).max(200) }).strict(),
  z.object({ accion: z.literal("mostrar"), id: z.string().max(40), visible: z.boolean() }).strict(),
  z.object({ accion: z.literal("eliminar"), id: z.string().max(40) }).strict(),
  z.object({ accion: z.literal("descartar") }).strict(),
  z.object({ accion: z.literal("publicar") }).strict(),
]);
export type AccionFormulario = z.infer<typeof AccionFormulario>;
export type AccionBorrador = Exclude<AccionFormulario, { accion: "descartar" | "publicar" }>;
