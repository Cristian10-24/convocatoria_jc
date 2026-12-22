// Textos de «Posibles duplicados». Solo datos.
import type { Motivo } from "../panel/filtrosDuplicados";

export const MOTIVO: Record<Motivo, { nombre: string; ayuda: string }> = {
  documento: { nombre: "Mismo documento", ayuda: "Casi siempre es la misma persona, aunque cambie el tipo de documento o el país." },
  nombre: { nombre: "Nombre parecido y misma fecha de nacimiento", ayuda: "Suele ser la misma persona con un dato mal escrito." },
  correo: { nombre: "Mismo correo", ayuda: "También pasa con hermanos o con el correo de un colegio." },
  whatsapp: { nombre: "Mismo WhatsApp", ayuda: "También pasa en una misma familia." },
};

export const ESTADO_GRUPO = {
  pendiente: { nombre: "Por revisar", clase: "chip c-alerta" },
  misma: { nombre: "Misma persona", clase: "chip c-si" },
  distintas: { nombre: "Personas distintas", clase: "chip c-si" },
} as const;

export const SOLO_LECTURA = "Puedes consultar los grupos con inscripciones de tus países. Solo Administración decide.";
