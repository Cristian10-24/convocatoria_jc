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
  // Pase firmado por el servidor al empezar: solo se mira en la prórroga del cierre (ver plazo.ts).
  pase: z.string().max(400).optional(),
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

export type RespuestaExito = { radicado: string; nombres: string; yaExistia: boolean };
export type RespuestaError = {
  error: "muy_grande" | "datos_invalidos" | "origen" | "limite" | "bot" | "verificacion" | "cerrada" | "mantenimiento" | "no_disponible" | "duplicado" | "interno";
  errores?: Record<string, string>;
  paso?: string;
};
