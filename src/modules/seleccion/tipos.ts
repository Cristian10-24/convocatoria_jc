// Lo que la selección necesita saber de las personas inscritas. Un módulo no importa de otro: `src/app/_datos/personas.ts`
// conecta esta interfaz con el módulo de inscripción.
import type { PaisSlug } from "@/shared/config/paises";
import type { Pregunta, Respuestas } from "./fase1/criterios";

export type Persona = {
  id: string;
  radicado: string;
  nombres: string;
  apellidos: string;
  correo: string;
  pais: PaisSlug;
  /** Ciudad sede en la que participa. */
  ciudad: string;
  /** La misma ciudad con su país: «col|bogota». */
  lugar: string;
  tipoDocumento: string;
  documento: string;
  fechaNacimiento: string;
  whatsapp: string;
};

export type Personas = {
  porIds(ids: string[]): Promise<Persona[]>;
  /** De estos números de inscripción, los que existen en la convocatoria. */
  existentes(radicados: string[]): Promise<Set<string>>;
  /** De estas inscripciones, las marcadas como «Repetidas»: no siguen en la selección. */
  repetidas(ids: string[]): Promise<Set<string>>;
};

export type Alcance = { paises: readonly PaisSlug[] };
export type Actor = { id: string; nombre: string };

/** Lo que la fase 1 lee de las inscripciones. */
export type Inscripciones = {
  /** Preguntas del formulario que sirven como criterio. De las sociodemográficas, solo los ingresos. */
  preguntas(): Pregunta[] | Promise<Pregunta[]>;
  /** Ciudades sede de todos los países, en el orden en que se muestran. */
  lugares(): Lugar[] | Promise<Lugar[]>;
  /** Respuestas de todas las inscripciones, solo de esas preguntas. */
  respuestas(campos: string[]): Promise<Respuestas[]>;
  /** Cambia si entra una inscripción o se decide un posible duplicado. */
  estado(): Promise<{ huella: string; porPais: Partial<Record<PaisSlug, number>> }>;
  /** Ids que coinciden con una búsqueda por nombre, documento, correo o número. */
  buscar(texto: string): Promise<Set<string>>;
  /** Género y poblaciones de una persona, en texto. */
  reservados(id: string): Promise<{ nombre: string; valor: string }[]>;
};
export type Lugar = { id: string; pais: PaisSlug; nombre: string };
