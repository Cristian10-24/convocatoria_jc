// Contrato de POST /api/seguimiento (lo usan el navegador y la ruta). Seguimiento propio, anónimo y sin cookies del
// recorrido por el formulario: cuenta a todas las personas, acepten o no las cookies.
// Nunca lleva respuestas del formulario ni datos personales: solo país, sede, nombre del paso, nombre del campo con
// error, UTM, ubicación del botón de origen y tipo de dispositivo.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";

export const RUTA_SEGUIMIENTO = "/api/seguimiento";
/** Eventos por IP cada 15 minutos (una sesión manda ~30; los colegios comparten IP). */
export const LIMITE_SEGUIMIENTO = 3000;

export const EVENTOS_SEGUIMIENTO = ["abierto", "retomada", "paso_visto", "paso_completado", "paso_anterior", "error_validacion", "enviada", "exitosa"] as const;
export type EventoSeguimiento = (typeof EVENTOS_SEGUIMIENTO)[number];

const id = z.string().regex(/^[a-z][a-z0-9_]{1,29}$/);
const campo = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/);
const utm = z.string().trim().max(100).optional();

export const CuerpoSeguimiento = z.object({
  sesion: z.uuid(),
  pais: z.enum(PAISES),
  evento: z.enum(EVENTOS_SEGUIMIENTO),
  paso: id.optional(),
  numero: z.number().int().min(1).max(30).optional(),
  campos: z.array(campo).max(10).optional(),
  sede: id.optional(),
  origen: z
    .object({ utm_source: utm, utm_medium: utm, utm_campaign: utm, utm_content: utm, utm_term: utm, utm_id: utm, origen: z.string().max(40).optional(), ubicacion: z.string().max(40).optional() })
    .optional(),
});
export type CuerpoSeguimiento = z.infer<typeof CuerpoSeguimiento>;
