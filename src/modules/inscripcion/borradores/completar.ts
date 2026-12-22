// Lo único de los borradores que usa /api/inscripciones: marcar como completado el borrador de quien terminó.
// Archivo aparte a propósito: no importa las definiciones de los países, así un país con su configuración rota no
// afecta la inscripción de los demás (ver tests/inscripcion-aislamiento.test.ts).
import "server-only";
import { entorno } from "@/shared/config/env";
import type { PaisSlug } from "@/shared/config/paises";
import { normalizarCorreo } from "@/shared/validation/correo";
import { marcarCompletado } from "./repository";

type Persona = { correo: string; nombres?: string; apellidos?: string; idLocal?: string };

export async function completarBorrador(pais: PaisSlug, p: Persona, ahora = new Date()): Promise<void> {
  await marcarCompletado({ convocatoria: entorno().CONVOCATORIA_ID, pais, correo: normalizarCorreo(p.correo) }, p, ahora);
}
