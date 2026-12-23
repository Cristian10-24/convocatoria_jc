// Fases de la convocatoria: nombre, tipo, fechas y orden. Funciones puras: las usan el servidor (qué se acepta), la pantalla
// «Fases» (qué avisar antes de guardar) y la selección (cuándo empieza y termina cada una).
// Las fechas son días en hora de Bogotá, iguales para los cuatro países; el último día termina a las 11:59 p. m.
import { z } from "zod";
import { aLocal, faseDe, instante, limite, type Programacion } from "./calendario";
import { NOMBRE_PAIS, type PaisSlug } from "./paises";

export const TIPOS_FASE = ["filtro", "prueba", "preguntas", "entrevista", "final", "contrato"] as const;
export type TipoFase = (typeof TIPOS_FASE)[number];
export const NOMBRE_TIPO: Record<TipoFase, string> = { filtro: "Filtro automático", prueba: "Prueba externa", preguntas: "Preguntas", entrevista: "Entrevista", final: "Selección final", contrato: "Contrato" };
/** Qué se necesita para pasar, según el tipo. Se propone al agregar una fase. */
export const PASA_TIPO: Record<TipoFase, string> = {
  filtro: "Cumplir los criterios y llegar al puntaje mínimo.",
  prueba: "Hacer la prueba completa.",
  preguntas: "Responder todas las preguntas.",
  entrevista: "Asistir y tener la nota de los jurados.",
  final: "Quedar dentro de los cupos de su ciudad.",
  contrato: "Firmar el contrato. En menores, firma el representante legal.",
};
export const llevaDos = (t: TipoFase): boolean => t === "prueba" || t === "preguntas";

const Dia = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, "Escribe una fecha válida.");
export const MAX_FASES = 20;
export const Fase = z.object({
  id: z.string().regex(/^[a-z0-9]{1,12}$/),
  nombre: z.string().trim().min(1, "Escribe el nombre de la fase.").max(80, "Escribe un nombre de máximo 80 letras."),
  tipo: z.enum(TIPOS_FASE),
  /** Prueba externa y preguntas a la vez: hay que completar las dos. */
  ambas: z.boolean().optional(),
  inicio: Dia.optional(),
  fin: Dia.optional(),
  pasa: z.string().trim().min(1, "Escribe qué se necesita para pasar.").max(300, "Escribe máximo 300 letras."),
  activa: z.boolean(),
}).strict();
export type Fase = z.infer<typeof Fase>;

/** Las fases con pantalla propia en Selección: sus fechas mandan ahí, así que siempre existen, activas y en este orden. */
export const FASE_1 = "f1", FASE_2 = "f2";
const CON_PANTALLA = [FASE_1, FASE_2];
export const esPropia = (id: string): boolean => CON_PANTALLA.includes(id);

/** Fases con las que empieza la app, hasta que se guarde algo en «Fases» (Fundación, dic. 2026). */
export const FASES_INICIALES: readonly Fase[] = [
  { id: FASE_1, nombre: "Fase 1: filtro y puntaje", tipo: "filtro", inicio: "2027-02-16", fin: "2027-02-17", pasa: PASA_TIPO.filtro, activa: true },
  { id: FASE_2, nombre: "Fase 2: prueba y preguntas", tipo: "prueba", ambas: true, inicio: "2027-02-18", fin: "2027-02-22", pasa: "Hacer la prueba de 10 minutos y responder las dos preguntas.", activa: true },
  { id: "f3", nombre: "Fase 3: entrevistas", tipo: "entrevista", inicio: "2027-02-23", fin: "2027-03-05", pasa: PASA_TIPO.entrevista, activa: true },
  { id: "f4", nombre: "Selección final", tipo: "final", inicio: "2027-03-08", fin: "2027-03-10", pasa: PASA_TIPO.final, activa: true },
  { id: "f5", nombre: "Contratos", tipo: "contrato", inicio: "2027-03-11", fin: "2027-03-15", pasa: PASA_TIPO.contrato, activa: true },
];

// ---------- Estado ----------
export type EstadoFase = "desactivada" | "sin_fechas" | "programada" | "en_curso" | "terminada";
export const hoyBogota = (ahora: number): string => aLocal(ahora, "col").slice(0, 10);
export const sumarDias = (dia: string, n: number): string => new Date(Date.parse(dia) + n * 86_400_000).toISOString().slice(0, 10);

export function estadoFase(f: Pick<Fase, "activa" | "inicio" | "fin">, ahora: number): EstadoFase {
  const hoy = hoyBogota(ahora);
  return !f.activa ? "desactivada" : !f.inicio || !f.fin ? "sin_fechas" : hoy < f.inicio ? "programada" : hoy <= f.fin ? "en_curso" : "terminada";
}
/** Una fase que ya empezó no se edita, no se mueve y no se desactiva: todas las personas pasan con las mismas reglas. */
export const yaEmpezo = (f: Fase, ahora: number): boolean => ["en_curso", "terminada"].includes(estadoFase(f, ahora));
/** Lo único que cambia en una fase que ya empezó es su cierre. Si terminó, solo mientras no haya empezado otra después. */
export function sePuedeAmpliar(fases: readonly Fase[], id: string, ahora: number): boolean {
  const i = fases.findIndex((f) => f.id === id), f = fases[i];
  const estado = f && estadoFase(f, ahora);
  return estado === "en_curso" || (estado === "terminada" && !fases.slice(i + 1).some((x) => yaEmpezo(x, ahora)));
}
/** Primer y último instante de la fase. El fin no se incluye. */
export const plazoFase = (f: Pick<Fase, "inicio" | "fin">): { abreEn: number; cierraEn: number } | null =>
  f.inicio && f.fin ? { abreEn: instante(`${f.inicio}T00:00`, "col"), cierraEn: limite(`${f.fin}T23:59`, "col") } : null;

// ---------- Cambios ----------
export type CampoFase = "nombre" | "inicio" | "fin" | "pasa";
export type ErroresFase = Partial<Record<CampoFase, string>>;
const MAX_DIAS = 366;

export function erroresFase(f: Fase, otras: readonly Fase[], ahora: number): ErroresFase {
  const e: ErroresFase = {};
  const nombre = f.nombre.trim().toLowerCase();
  if (!nombre) e.nombre = "Escribe el nombre de la fase.";
  else if (otras.some((x) => x.id !== f.id && x.nombre.toLowerCase() === nombre)) e.nombre = "Ya hay una fase con ese nombre.";
  if (!f.pasa.trim()) e.pasa = "Escribe qué se necesita para pasar.";
  if (esPropia(f.id) && !f.inicio) e.inicio = "Esta fase necesita fechas: la pantalla de Selección las usa.";
  else if (f.inicio && !f.fin) e.fin = "Elige cuándo termina.";
  else if (!f.inicio && f.fin) e.inicio = "Elige cuándo empieza.";
  else if (f.inicio && f.fin) {
    if (f.inicio <= hoyBogota(ahora)) e.inicio = "Elige una fecha futura. Una fase que ya empezó no se puede cambiar.";
    if (f.fin < f.inicio) e.fin = "Debe terminar después de empezar.";
    else if (f.fin > sumarDias(f.inicio, MAX_DIAS)) e.fin = "Dura más de un año. Revisa la fecha.";
  }
  return e;
}

/** Las fases que se corren al ampliar una: las siguientes que no han empezado, los mismos días. Vacío si no se cruzan. */
export function alCorrer(fases: readonly Fase[], id: string, fin: string, ahora: number): Fase[] {
  const i = fases.findIndex((f) => f.id === id), f = fases[i];
  if (!f?.fin || fin <= f.fin) return [];
  const dias = Math.round((Date.parse(fin) - Date.parse(f.fin)) / 86_400_000);
  const siguientes = fases.slice(i + 1).filter((x) => estadoFase(x, ahora) === "programada");
  return siguientes.some((x) => x.inicio! <= fin) ? siguientes.map((x) => ({ ...x, inicio: sumarDias(x.inicio!, dias), fin: sumarDias(x.fin!, dias) })) : [];
}

export const AccionFase = z.discriminatedUnion("accion", [
  /** `tras`: después de qué fase queda; vacío, al inicio. */
  z.object({ accion: z.literal("agregar"), fase: Fase.omit({ id: true }), tras: z.string().max(12) }).strict(),
  z.object({ accion: z.literal("editar"), fase: Fase }).strict(),
  z.object({ accion: z.literal("mover"), id: z.string().max(12), puesto: z.number().int().min(0).max(MAX_FASES) }).strict(),
  z.object({ accion: z.literal("activar"), id: z.string().max(12), activa: z.boolean() }).strict(),
  z.object({ accion: z.literal("ampliar"), id: z.string().max(12), fin: Dia, correr: z.boolean() }).strict(),
]);
export type AccionFase = z.infer<typeof AccionFase>;
export type ResultadoFases = { ok: true; fases: Fase[]; /** Para la persona. */ aviso: string; /** Para la auditoría. */ cambio: string } | { ok: false; errores: ErroresFase; mensaje: string };

const no = (mensaje: string, errores: ErroresFase = {}): ResultadoFases => ({ ok: false, mensaje, errores });
const invalida = (e: ErroresFase): ResultadoFases => no(Object.values(e)[0]!, e);
/** Lo mismo que guarda la pantalla lo calcula otra vez el servidor, con su propia hora. */
export function aplicar(fases: readonly Fase[], a: AccionFase, ahora: number): ResultadoFases {
  if (a.accion === "agregar") {
    const donde = a.tras ? fases.findIndex((f) => f.id === a.tras) : -1;
    if (a.tras && donde < 0) return no("La fase anterior ya no existe. Recarga la página.");
    if (fases.length >= MAX_FASES) return no(`Puede haber hasta ${MAX_FASES} fases.`);
    if (fases.slice(donde + 1).some((f) => yaEmpezo(f, ahora))) return no("Una fase nueva va después de las que ya empezaron.");
    const mayor = Math.max(0, ...fases.map((f) => Number(f.id.slice(1)) || 0));
    const f: Fase = limpia({ ...a.fase, id: `f${mayor + 1}` });
    const e = erroresFase(f, fases, ahora);
    if (Object.keys(e).length) return invalida(e);
    return { ok: true, fases: [...fases.slice(0, donde + 1), f, ...fases.slice(donde + 1)], aviso: `Agregaste «${f.nombre}».`, cambio: `Agregó «${f.nombre}»: ${rango(f)}` };
  }
  const id = a.accion === "editar" ? a.fase.id : a.id;
  const i = fases.findIndex((f) => f.id === id), f = fases[i];
  if (!f) return no("Esta fase ya no existe. Recarga la página.");
  const cambiar = (nueva: Fase) => fases.map((x) => (x.id === id ? nueva : x));

  if (a.accion === "ampliar") {
    if (!yaEmpezo(f, ahora)) return no("Esta fase todavía no empieza: edita sus fechas.");
    if (!sePuedeAmpliar(fases, id, ahora)) return no("No se puede ampliar: la fase siguiente ya comenzó.");
    const hoy = hoyBogota(ahora), desde = f.fin! >= hoy ? f.fin! : sumarDias(hoy, -1);
    if (a.fin <= desde) return invalida({ fin: `Elige una fecha posterior al ${diaCorto(desde)}. La fecha solo se puede ampliar.` });
    if (a.fin > sumarDias(f.inicio!, MAX_DIAS)) return invalida({ fin: "Dura más de un año. Revisa la fecha." });
    const corridas = a.correr ? alCorrer(fases, id, a.fin, ahora) : [];
    const n = corridas.length;
    return {
      ok: true, fases: cambiar({ ...f, fin: a.fin }).map((x) => corridas.find((c) => c.id === x.id) ?? x),
      aviso: `Ampliaste «${f.nombre}» hasta el ${diaCorto(a.fin)}${n ? ` y movimos ${n === 1 ? "la fase siguiente" : `las ${n} fases siguientes`}` : ""}.`,
      cambio: `Amplió «${f.nombre}»: ${diaCorto(f.fin!)} → ${diaCorto(a.fin)}${corridas.map((c) => `; «${c.nombre}» pasó a ${rango(c)}`).join("")}`,
    };
  }
  if (yaEmpezo(f, ahora)) return no("Esta fase ya empezó. Solo se puede ampliar su cierre.");

  if (a.accion === "editar") {
    // Activarla o desactivarla va aparte, con su confirmación.
    const nueva = limpia({ ...a.fase, activa: f.activa });
    if (esPropia(id) && (nueva.tipo !== f.tipo || Boolean(nueva.ambas) !== Boolean(f.ambas))) return no("El tipo de esta fase no se puede cambiar: tiene su propia pantalla en Selección.");
    const e = erroresFase(nueva, fases, ahora);
    if (Object.keys(e).length) return invalida(e);
    const partes = [
      ...(f.nombre !== nueva.nombre ? [`nombre: ${nueva.nombre}`] : []),
      ...(tipoDe(f) !== tipoDe(nueva) ? [`tipo: ${tipoDe(f)} → ${tipoDe(nueva)}`] : []),
      ...(rango(f) !== rango(nueva) ? [`fechas: ${rango(f)} → ${rango(nueva)}`] : []),
      ...(f.pasa !== nueva.pasa ? ["qué se necesita para pasar"] : []),
    ];
    return { ok: true, fases: cambiar(nueva), aviso: partes.length ? `Guardaste los cambios de «${nueva.nombre}».` : "", cambio: partes.length ? `Editó «${f.nombre}»: ${partes.join("; ")}` : "" };
  }
  if (a.accion === "activar") {
    if (f.activa === a.activa) return { ok: true, fases: [...fases], aviso: "", cambio: "" };
    if (!a.activa && esPropia(id)) return no("Esta fase no se puede desactivar: tiene su propia pantalla en Selección.");
    if (a.activa && f.inicio && f.inicio <= hoyBogota(ahora)) return no("Sus fechas ya pasaron. Edítala y ponle fechas futuras antes de activarla.");
    return { ok: true, fases: cambiar({ ...f, activa: a.activa }), aviso: `${a.activa ? "Activaste" : "Desactivaste"} «${f.nombre}».`, cambio: `${a.activa ? "Activó" : "Desactivó"} «${f.nombre}»` };
  }
  const j = Math.min(a.puesto, fases.length - 1);
  if (!puedeMover(fases, i, j, ahora)) return no(fases.slice(Math.min(i, j), Math.max(i, j) + 1).some((x) => yaEmpezo(x, ahora)) ? "No se puede pasar por encima de una fase que ya empezó." : "La fase 1 va siempre antes de la fase 2: quien pasa la primera llega a la segunda.");
  const nuevas = moverA(fases, i, j);
  return i === j ? { ok: true, fases: nuevas, aviso: "", cambio: "" } : { ok: true, fases: nuevas, aviso: `«${f.nombre}» quedó en el puesto ${j + 1}.`, cambio: `Movió «${f.nombre}»: puesto ${i + 1} → ${j + 1}` };
}
function moverA(fases: readonly Fase[], i: number, j: number): Fase[] {
  const L = [...fases];
  L.splice(j, 0, ...L.splice(i, 1));
  return L;
}
export function puedeMover(fases: readonly Fase[], i: number, j: number, ahora: number): boolean {
  if (!fases[i] || !fases[j] || fases.slice(Math.min(i, j), Math.max(i, j) + 1).some((f) => yaEmpezo(f, ahora))) return false;
  const orden = moverA(fases, i, j).map((f) => f.id);
  return orden.indexOf(FASE_1) < orden.indexOf(FASE_2);
}
function limpia({ ambas, inicio, fin, ...f }: Fase): Fase {
  return { ...f, nombre: f.nombre.trim(), pasa: f.pasa.trim(), ...(ambas && llevaDos(f.tipo) ? { ambas } : {}), ...(inicio ? { inicio } : {}), ...(fin ? { fin } : {}) };
}

// ---------- Textos ----------
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "16 feb" */
export const diaCorto = (dia: string): string => `${Number(dia.slice(8, 10))} ${MES[Number(dia.slice(5, 7)) - 1]}`;
/** "16 feb – 17 feb 2027" */
export function rango(f: Pick<Fase, "inicio" | "fin">): string {
  if (!f.inicio || !f.fin) return "Sin fechas";
  const [a, b] = [f.inicio.slice(0, 4), f.fin.slice(0, 4)];
  return `${f.inicio === f.fin ? "" : `${diaCorto(f.inicio)}${a === b ? "" : ` ${a}`} – `}${diaCorto(f.fin)} ${b}`;
}
export const tipoDe = (f: Pick<Fase, "tipo" | "ambas">): string => (f.ambas && llevaDos(f.tipo) ? "Prueba externa y preguntas" : NOMBRE_TIPO[f.tipo]);

/** Fechas por revisar: fases que se cruzan, o inscripciones que siguen cuando ya empezó la primera. No impiden guardar. */
export function porRevisar(fases: readonly Fase[], paises: readonly { pais: PaisSlug; programacion: Programacion }[], ahora: number): string[] {
  const L = fases.filter((f) => f.activa && f.inicio && f.fin), salida: string[] = [];
  L.slice(1).forEach((f, i) => {
    const a = L[i]!;
    if (f.inicio! <= a.fin!) salida.push(`«${f.nombre}» empieza el ${diaCorto(f.inicio!)}, antes de que termine «${a.nombre}» (${diaCorto(a.fin!)}).`);
  });
  const primera = L[0];
  if (!primera) return salida;
  for (const { pais, programacion: p } of paises) {
    const estado = faseDe(p, pais, ahora);
    if (estado === "cerrada" || estado === "pronto") continue;
    const cierre = p.cierra ? (p.prorroga ?? p.cierra).slice(0, 10) : "";
    if (!cierre) salida.push(`${NOMBRE_PAIS[pais]} no tiene fecha de cierre. «${primera.nombre}» empieza el ${diaCorto(primera.inicio!)} y necesita las inscripciones cerradas.`);
    else if (cierre > primera.inicio!) salida.push(`La inscripción de ${NOMBRE_PAIS[pais]} termina el ${diaCorto(cierre)}, después de que empiece «${primera.nombre}» (${diaCorto(primera.inicio!)}).`);
  }
  return salida;
}
