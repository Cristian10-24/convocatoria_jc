// Entrevistas: tipos, textos y validación. Funciones puras: las usan el servidor, el panel, la tabla del jurado y las hojas.
// Una jornada es un día en la mañana o en la tarde, con las personas de una o varias ciudades. Tiene hasta cuatro paneles y
// cada panel, sus turnos. Las horas son de Bogotá para todos los países.
import { z } from "zod";
import { aLocal, diaDe, horaDe, instante } from "@/shared/config/calendario";
import { diaCorto, sumarDias, type Fase } from "@/shared/config/fases";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";

export const MAX_PANELES = 4;
export const PREGUNTAS_POR_PERSONA = 3;
export const NOTA_MAXIMA = 5;
/** Lo que puede sumar una persona: Capitán, Jurado 1 y Jurado 2, tres preguntas de 1 a 5. */
export const TOTAL_MAXIMO = 45;
export const MAX_COMENTARIO = 500;
/** Sin señales de un jurado durante estos minutos, el Soporte puede calificar en su lugar. */
export const MINUTOS_SIN_SENAL = 5;

/** Cuántos cambios lleva cada envío de la tabla de un jurado. */
export const OPS_POR_ENVIO = 25;

export const PUESTOS = ["cap", "j1", "j2", "sop"] as const;
export type Puesto = (typeof PUESTOS)[number];
export const esPuesto = (v: unknown): v is Puesto => (PUESTOS as readonly unknown[]).includes(v);
export const NOMBRE_PUESTO: Record<Puesto, string> = { cap: "Capitán", j1: "Jurado 1", j2: "Jurado 2", sop: "Soporte" };
/** Los que suman en el total. */
export const PRINCIPALES = ["cap", "j1", "j2"] as const;
export type Principal = (typeof PRINCIPALES)[number];

export type Horario = "m" | "t";
export type Publico = "bac" | "col" | "mix";
export const NOMBRE_HORARIO: Record<Horario, string> = { m: "Mañana", t: "Tarde" };
export const NOMBRE_PUBLICO: Record<Publico, string> = { bac: "Egresados", col: "De colegio", mix: "Mixta" };
export const ESCALA = ["", "Muy mal", "Mal", "Regular", "Bueno", "Excelente"] as const;
export const DISPONIBILIDADES = ["Entre semana - Mañana", "Entre semana - Tarde", "Sábados - Mañana", "Sábados - Tarde", "Entre semana - Ambos", "Sábados - Ambos"] as const;

const Dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/), Hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Escribe una hora válida.");
export const Enlace = z.string().trim().max(500).transform((v) => (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(v) ? `https://${v}` : v)).refine((v) => !v || (URL.canParse(v) && new URL(v).protocol === "https:"), "Escribe un enlace que empiece por https://.");
const entero = (a: number, b: number) => z.number().int().min(a).max(b);
export const Config = z.object({
  dias: z.array(Dia).min(1, "Elige al menos un día.").max(60).transform((d) => [...new Set(d)].sort()),
  /** Primer turno de la mañana y de la tarde. */
  m: Hora, t: Hora,
  /** Minutos antes del primer turno en que se conecta el equipo. */
  ali: entero(0, 60), dur: entero(10, 60), por: entero(1, 6), tur: entero(4, 14), pan: entero(1, MAX_PANELES),
  /** El descanso va después de este turno y dura estos minutos. */
  des: entero(1, 14), dmi: entero(0, 60),
  /** Minutos antes de su turno en que se cita a cada persona. */
  cit: entero(0, 30),
  preguntas: z.array(z.object({ texto: z.string().trim().min(1, "Escribe las tres preguntas.").max(300, "Escribe máximo 300 letras."), mide: z.string().trim().max(120) }).strict()).length(PREGUNTAS_POR_PERSONA),
}).strict()
  .refine((c) => c.des < c.tur, { path: ["des"], message: "El descanso va antes del último turno." })
  .refine((c) => minutos(c.m) + duraJornada(c) <= minutos(c.t) - c.ali, { path: ["t"], message: "La mañana termina después de que el equipo se conecta en la tarde. Revisa las horas." })
  .refine((c) => minutos(c.t) + duraJornada(c) < 24 * 60, { path: ["t"], message: "La tarde termina después de la medianoche. Revisa las horas." });
export type Config = z.infer<typeof Config>;
export type Pregunta = Config["preguntas"][number];
export const duraJornada = (c: { tur: number; dur: number; dmi: number }): number => c.tur * c.dur + c.dmi;

/** Las de la Fundación. Se pueden cambiar en Configuración hasta que se ponga la primera nota. */
const PREGUNTAS: Pregunta[] = [
  { texto: "¿Cuál ha sido el reto o desafío más difícil que has tenido que superar? ¿Cómo lo lograste?", mide: "Resiliencia y determinación" },
  { texto: "¿Cuál ha sido el error o equivocación más grande que has cometido y qué aprendiste de esto?", mide: "Capacidad de reflexión y aprendizaje" },
  { texto: "¿Cuál ha sido el papel de la tecnología en tu vida y qué es lo más valioso que te ha aportado?", mide: "Convicción y vocación en la tecnología" },
];
/** Los días de la fase, sin domingos y sin el primero. Con ellos empieza la configuración, hasta que alguien la guarde. */
export function configInicial(fase: Pick<Fase, "inicio" | "fin"> | undefined): Config {
  return { dias: diasDeFase(fase).slice(1).filter((d) => diaSemana(d)), m: "08:40", t: "14:00", ali: 20, dur: 20, por: 4, tur: 11, pan: 4, des: 5, dmi: 20, cit: 5, preguntas: PREGUNTAS };
}
export function diasDeFase(f: Pick<Fase, "inicio" | "fin"> | undefined): string[] {
  const dias: string[] = [];
  if (f?.inicio && f.fin) for (let d = f.inicio; d <= f.fin && dias.length < 60; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

export type Persona = {
  id: string; radicado: string; nombres: string; apellidos: string; pais: PaisSlug; ciudad: string; /** «col|bogota» */ lugar: string; correo: string; celular: string;
  colegio: string; /** «11.°» o «Bachiller» */ grado: string; egresado: boolean; repetida: boolean;
};
export type Usuario = { id: string; nombre: string; correo: string; activo: boolean };
export type DatosJurado = { org: string; tel: string };

export type Equipo = Record<Puesto, string[]>;
export const EQUIPO_VACIO: Equipo = { cap: [], j1: [], j2: [], sop: [] };
/** Algo que cambió en la hoja del panel. Sirve para avisar a quien ya la imprimió. */
export type CambioPanel = { v: number; en: number; tipo: "entra" | "sale" | "equipo" | "datos"; id?: string; s?: number };
export type Panel = {
  enlace: string; equipo: Equipo;
  /** Las personas de cada turno, en orden: `turnos[0]` es el S1. */
  turnos: string[][];
  /** Versión de la hoja: sube con cada cambio que se vea en ella. */
  v: number; cambios: CambioPanel[];
  /** Estuvieron en este panel y ya no. Si llega una nota suya desde un equipo sin conexión, se recibe para revisarla. */
  salieron: string[]; antes: { u: string; p: Puesto }[];
  /** El Soporte califica en lugar de este puesto. */
  sustituye?: Principal;
};
export type Jornada = {
  /** Identifica a la jornada para siempre: no se reutiliza. */
  n: number; codigo: string; pais: PaisSlug; /** «col|bogota» */ ciudades: string[]; dia: string; horario: Horario; /** Hora del primer turno. */ hora: string; publico: Publico;
  paneles: Panel[]; cerrada?: { en: number; por: string };
};
export type MotivoSin = "lleno" | "quit";
export type Agenda = {
  revision: number; config: Config | null;
  /** null: todavía no se han creado. */
  jornadas: Jornada[] | null;
  ultimo: number; sin: Record<string, MotivoSin>;
  /** No asistieron y se decidió no darles otra fecha. */
  norepro: string[];
  jurados: Record<string, DatosJurado>;
};
/** Un lugar en la agenda. `p` empieza en 0 y `s` en 1. */
export type Turno = { j: Jornada; p: number; s: number; hora: string };

export type EstadoJornada = "prog" | "cur" | "fin" | "cer";
export const ESTADO_JORNADA: Record<EstadoJornada, { nombre: string; clase: string }> = {
  prog: { nombre: "Programada", clase: "chip c-no" }, cur: { nombre: "En curso", clase: "chip c-info" }, fin: { nombre: "Por cerrar", clase: "chip c-alerta" }, cer: { nombre: "Cerrada", clase: "chip c-si" },
};
export type EstadoPersona = "ok" | "inc" | "cur" | "no" | "duda" | "pen";
export const ESTADO_PERSONA: Record<EstadoPersona, { nombre: string; clase: string }> = {
  ok: { nombre: "Completo", clase: "chip c-si" }, inc: { nombre: "Incompleto", clase: "chip c-mal" }, cur: { nombre: "En curso", clase: "chip c-info" },
  no: { nombre: "No asistió", clase: "chip c-no" }, duda: { nombre: "Por revisar", clase: "chip c-alerta" }, pen: { nombre: "Pendiente", clase: "chip c-no" },
};
export const MOTIVOS = ["falto", "por", "quit", "lleno"] as const;
export type Motivo = (typeof MOTIVOS)[number];
export const NOMBRE_MOTIVO: Record<Motivo, { nombre: string; clase: string }> = {
  falto: { nombre: "No asistió", clase: "chip c-mal" }, por: { nombre: "Por asignar", clase: "chip c-no" }, quit: { nombre: "Salió de su turno", clase: "chip c-alerta" }, lleno: { nombre: "No quedó espacio", clase: "chip c-alerta" },
};

export const RUTA_JURADO = "/admin/jurado";

// ---------- Fechas y horas ----------
const SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const diaSemana = (d: string): number => new Date(`${d}T00:00:00Z`).getUTCDay();
export const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
export const nombreDia = (d: string): string => mayuscula(SEMANA[diaSemana(d)]!);
/** "25 de febrero" */
export const diaMes = (d: string): string => diaDe(`${d}T00:00`);
/** "jueves 25 de febrero" */
export const diaLargo = (d: string): string => `${SEMANA[diaSemana(d)]} ${diaMes(d)}`;
/** "Jue 25 feb" */
export const diaBreve = (d: string): string => `${nombreDia(d).slice(0, 3)} ${diaCorto(d)}`;
export function minutos(h: string): number { return Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)); }
export const aHora = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const horaLegible = (h: string): string => horaDe(`2027-01-01T${h}`);
export const instanteDe = (dia: string, hora: string): number => instante(`${dia}T${hora}`, "col");
/** "Jueves 25 de febrero, en la mañana" */
export const cuando = (j: Pick<Jornada, "dia" | "horario">): string => `${mayuscula(diaLargo(j.dia))}, en la ${j.horario === "m" ? "mañana" : "tarde"}`;
/** La hora en el país de la persona, si no es la de Colombia. */
export function horaEn(dia: string, hora: string, pais: PaisSlug): string | null {
  const local = aLocal(instanteDe(dia, hora), pais);
  return local.slice(11) === hora ? null : horaDe(local);
}
/** "jueves 25 de febrero a las 8:35 a. m. (hora de Colombia)". Con otra hora en su país, van las dos. */
export function citaDe(dia: string, hora: string, pais: PaisSlug): string {
  const alla = horaEn(dia, hora, pais), dicha = (h: string) => `a ${h.startsWith("1:") ? "la" : "las"} ${h}`;
  return alla ? `${diaLargo(dia)} ${dicha(alla)} (hora de ${NOMBRE_PAIS[pais]}; ${horaLegible(hora)} en Colombia)` : `${diaLargo(dia)} ${dicha(horaLegible(hora))} (hora de Colombia)`;
}
export const nombrePanel = (p: number): string => `Panel ${p + 1}`;
/** "Ana, Luis y Eva" */
export const enumerar = (l: readonly string[]): string => l.join(", ").replace(/, ([^,]*)$/, " y $1");
const numero = new Intl.NumberFormat("es", { useGrouping: "always" });
export const cifra = (n: number): string => numero.format(n);
export const cuantas = (n: number, uno: string, varios: string): string => `${cifra(n)} ${n === 1 ? uno : varios}`;
export const nombreDe = (p: Pick<Persona, "nombres" | "apellidos">): string => `${p.nombres} ${p.apellidos}`.trim();
export const sinPunto = (t: string): string => t.replace(/\.$/, "");
export const unDecimal = (n: number): string => n.toLocaleString("es", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
