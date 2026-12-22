// Fechas de «Posibles duplicados». Cada inscripción, en la hora de su país; las decisiones, en la de Bogotá.
import { aLocal, fechaHora } from "@/shared/config/calendario";
import type { PaisSlug } from "@/shared/config/paises";

export const fechaHoraDe = (iso: string, pais: PaisSlug = "col"): string => fechaHora(aLocal(Date.parse(iso), pais));
/** Fecha sin hora ("2009-01-20"): no se corre de día por la zona horaria. */
export const soloDia = (fecha: string): string => fechaHora(`${fecha}T00:00`).split(",")[0]!;
