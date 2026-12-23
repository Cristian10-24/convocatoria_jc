// Contrato HTTP de POST /api/inscripciones (lo usan la ruta y el formulario del navegador).
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";
import { CAMPO_TRAMPA } from "@/shared/security/antibots";

export const RUTA_API = "/api/inscripciones";
export const RUTA_PLAZO = "/api/inscripciones/plazo";

const utm = z.string().max(100).optional();

/** Sobre del envío: los datos del formulario + señales antibots + metadatos. */
export const SobreEnvio = z.object({
  pais: z.enum(PAISES),
  datos: z.record(z.string(), z.unknown()),
  [CAMPO_TRAMPA]: z.string().max(200).optional(),
  iniciadoEn: z.number().optional(),
  turnstile: z.string().max(2048).optional(),
  idempotencia: z.uuid().optional(),
  // UTM y fbclid con los que llegó la visita, y desde dónde abrió el formulario (plan de medición).
  // Elección del banner de cookies por categorías. Solo con publicidad: true se envía la conversión a Meta desde el
  // servidor. ("aceptado"/"rechazado" es la forma anterior: aceptado = todas las categorías.)
  consentimiento: z.union([z.enum(["aceptado", "rechazado"]), z.object({ analitica: z.boolean(), publicidad: z.boolean() })]).optional(),
  // Sesión del seguimiento propio (anónima): al guardar la inscripción se marca como finalizada.
  sesion: z.uuid().optional(),
  // Avance del dispositivo: dice cuál borrador se completó cuando varias personas comparten correo.
  borrador: z.uuid().optional(),
  // Pase firmado por el servidor al empezar: solo se mira en la prórroga del cierre (ver plazo.ts).
  pase: z.string().max(400).optional(),
  // Versión del formulario que tenía a la vista (sin ella, la original): se valida con esa y no con la que se publicó después.
  formulario: z.number().int().min(1).optional(),
  origen: z.object({ utm_source: utm, utm_medium: utm, utm_campaign: utm, utm_content: utm, utm_term: utm, utm_id: utm, fbclid: z.string().max(300).optional(), origen: z.string().max(40).optional(), ubicacion: z.string().max(40).optional() }).optional(),
});
export type SobreEnvio = z.infer<typeof SobreEnvio>;

/** Consulta del plazo al abrir el formulario. */
export const CuerpoPlazo = z.object({ pais: z.enum(PAISES), pase: z.string().max(400).optional(), sesion: z.uuid().optional() });
export type CuerpoPlazo = z.infer<typeof CuerpoPlazo>;
/** "prorroga" solo llega a quien ya había empezado; a los demás les llega "cerrada". */
export type RespuestaPlazo =
  | { fase: "abierta"; pase: string }
  | { fase: "prorroga"; hasta: string }
  | { fase: "proxima" | "cerrada" | "mantenimiento" };

/** ¿Esta persona ya se inscribió? Se pregunta al completar Datos personales; exige documento Y fecha de nacimiento. */
export const RUTA_YA_INSCRITA = "/api/inscripciones/ya-inscrita";
export const CuerpoYaInscrita = z.object({ pais: z.enum(PAISES), tipoDocumento: z.string().max(20), documento: z.string().max(30), fechaNacimiento: z.string().max(10) });
export type CuerpoYaInscrita = z.infer<typeof CuerpoYaInscrita>;
/** `permiso` solo llega si ya está inscrita. */
export type RespuestaYaInscrita = { permiso?: string };

/** Enviar al correo registrado un enlace para ver la inscripción, y leerla con ese enlace. */
export const RUTA_ENLACE = "/api/inscripciones/enlace";
export const RUTA_CONSULTA = "/api/inscripciones/consulta";
export const PAGINA_CONSULTA = "/mi-inscripcion";
/** Minutos que vale el enlace. */
export const MINUTOS_CONSULTA = 30;
export const CuerpoEnlace = z.object({ permiso: z.string().max(400) });
export const CuerpoConsulta = z.object({ token: z.string().max(400) });
export type VistaInscripcion = { radicado: string; nombre: string; pais: string; fecha: string; secciones: { titulo: string; filas: { etiqueta: string; valor: string }[] }[] };

export type RespuestaExito = { radicado: string; nombres: string; yaExistia: boolean };
export type RespuestaError = {
  error: "muy_grande" | "datos_invalidos" | "origen" | "limite" | "bot" | "verificacion" | "cerrada" | "mantenimiento" | "no_disponible" | "duplicado" | "interno";
  errores?: Record<string, string>;
  paso?: string;
  /** Con "duplicado": permiso firmado para pedir el enlace que muestra la inscripción. */
  permiso?: string;
};
