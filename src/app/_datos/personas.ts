// Conecta la selección con las inscripciones (un módulo no importa de otro: se unen aquí, en `app`).
import "server-only";
import { leerFormularios } from "@/modules/inscripcion/formulario/leer";
import { repetidasEntre } from "@/modules/inscripcion/panel/decisiones";
import { datosReservados, estadoInscripciones, idsQueCoinciden, leerLugares, personasPorIds, preguntasDeCriterios, radicadosExistentes, respuestasParaCriterios } from "@/modules/inscripcion/panel/paraSeleccion";
import { corregirCorreo } from "@/modules/inscripcion/panel/editar";
import type { Inscripciones, Personas } from "@/modules/seleccion/tipos";

export const personas: Personas = { porIds: personasPorIds, existentes: radicadosExistentes, repetidas: repetidasEntre };
export const inscripciones: Inscripciones = {
  preguntas: async () => preguntasDeCriterios(await leerFormularios()), lugares: async () => (await leerLugares()).lista, respuestas: respuestasParaCriterios, estado: estadoInscripciones, buscar: idsQueCoinciden, reservados: datosReservados,
};
export { corregirCorreo };
