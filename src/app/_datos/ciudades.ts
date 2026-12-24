// Conecta las landings con las ciudades del panel (un módulo no importa de otro: se unen aquí, en `app`).
import "server-only";
import { sedesCambiadas } from "@/modules/inscripcion/formulario/almacen";
import type { PaisSlug } from "@/shared/config/paises";

/** Las sedes de un país si ya no son las del código. null: la landing conserva su texto. */
export const sedesDeLanding = (pais: PaisSlug): Promise<string[] | null> => sedesCambiadas(pais);
