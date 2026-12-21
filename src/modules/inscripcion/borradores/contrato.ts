// Contrato de los borradores de inscripción (navegador ↔ servidor). Solo datos de contacto: nombres, apellidos,
// correo y WhatsApp, más país, sede, UTM y último paso. Nunca datos sociodemográficos ni las demás respuestas.
// `local` es el identificador del avance guardado en el dispositivo (borrador.ts): vincula ambos para retomar.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";

export const RUTA_BORRADOR = "/api/borradores";
export const RUTA_RETOMAR = "/api/borradores/retomar";
export const RUTA_BAJA = "/api/borradores/baja";

/** Recordatorios por persona como máximo. */
export const MAX_RECORDATORIOS = 2;
/** Horas sin actividad para quedar «pendiente de recordatorio». */
export const HORAS_SIN_ACTIVIDAD = 24;
/** Días que vale el enlace para retomar. */
export const DIAS_ENLACE_RETOMAR = 7;
/** Días después del cierre del país en que se borra el borrador (TTL). */
export const DIAS_TRAS_CIERRE = 60;

const texto = (max: number) => z.string().trim().max(max);
const utm = z.string().trim().max(100).optional();

export const CuerpoBorrador = z.object({
  pais: z.enum(PAISES),
  correo: texto(120),
  nombres: texto(80).optional(),
  apellidos: texto(80).optional(),
  whatsapp: texto(30).optional(),
  sede: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/).optional(),
  paso: z.string().regex(/^[a-z][a-z0-9_]{1,29}$/),
  local: z.uuid().optional(),
  origen: z.object({ utm_source: utm, utm_medium: utm, utm_campaign: utm, utm_content: utm, utm_term: utm, utm_id: utm }).optional(),
});
export type CuerpoBorrador = z.infer<typeof CuerpoBorrador>;

/** Lo que devuelve /api/borradores/retomar: los datos de contacto para precargar, el último paso alcanzado y el
 *  identificador del avance local (si ese dispositivo lo tiene, se restaura completo). `pase` prueba cuándo empezó,
 *  para poder enviar en la prórroga del cierre desde otro dispositivo. */
export type DatosRetomar = { nombres: string; apellidos: string; correo: string; whatsapp?: string; sede?: string; ultimoPaso?: string; local?: string; pase?: string };
