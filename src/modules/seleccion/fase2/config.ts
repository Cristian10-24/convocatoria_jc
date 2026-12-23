// Fase 2: fechas, las dos preguntas, límites y textos comunes. Lo usan la página del postulante, los correos y el panel.
import { aLocal, diaDe, horaDe, limite, limiteALocal } from "@/shared/config/calendario";
import { plazoFase } from "@/shared/config/fases";
import { CONTACTO } from "@/shared/config/sitio";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";

export type Trato = "tu" | "vos";
export type Texto = { tu: string; vos: string };
export const tratoDe = (pais: PaisSlug): Trato => (pais === "uy" ? "vos" : "tu");

/** Primer y último día, como están en «Fases». Van en hora de Colombia, igual para todos los países. */
export type Dias = { inicio: string; fin: string };
export type Momento = "antes" | "abierta" | "terminada";
export function momentoFase2(d: Dias, ahora: number): Momento {
  const { abreEn, cierraEn } = plazoFase(d)!;
  return ahora < abreEn ? "antes" : ahora < cierraEn ? "abierta" : "terminada";
}

/** Adónde escribe quien tiene un problema con la prueba. */
export const CORREO_AYUDA = CONTACTO.correo;

/**
 * Las dos preguntas. Faltan: las entrega la Fundación. Mientras alguna esté en null no salen correos con accesos y la
 * página no recibe respuestas, para que nadie llegue a una tarea vacía.
 */
const PREGUNTAS: readonly [Texto | null, Texto | null] = [null, null];
let preguntas: readonly (Texto | null)[] = PREGUNTAS;
/** Solo para pruebas. Sin valor, vuelve a las reales. */
export function usarPreguntas(p?: readonly [Texto, Texto]): void {
  preguntas = p ?? PREGUNTAS;
}
export function leerPreguntas(trato: Trato): string[] | null {
  const lista = preguntas.map((p) => p?.[trato] ?? "");
  return lista.every(Boolean) ? lista : null;
}
export const MIN_RESPUESTA = 100;
export const MAX_RESPUESTA = 600;
export const respuestaCompleta = (t: string): boolean => t.trim().length >= MIN_RESPUESTA && t.length <= MAX_RESPUESTA;

export const PAGINA_FASE2 = "/fase-2";
/** El enlace del correo. La página abierta renueva el suyo, para que nadie pierda lo que está escribiendo. */
export const HORAS_ENLACE = 48;
export const MINUTOS_OTRO_ENVIO = 5;
export const MAX_ENVIOS_DIA = 6;

const DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const diaSemana = (local: string) => DIA[new Date(`${local}:00Z`).getUTCDay()]!;
/** "lunes 22 de febrero" */
const diaLargo = (local: string) => `${diaSemana(local)} ${diaDe(local)}`;
export type Fechas = { desde: string; hasta: string; hora: string; aca: string | null };
/** Las fechas como se muestran. `aca`: la hora del cierre en el país de la persona, si no es la de Colombia. */
export function fechasFase2(d: Dias, pais: PaisSlug): Fechas {
  const ultimo = `${d.fin}T23:59`, cierre = limite(ultimo, "col"), local = limiteALocal(cierre, pais);
  return {
    desde: diaLargo(`${d.inicio}T00:00`), hasta: diaLargo(ultimo), hora: horaDe(ultimo),
    aca: aLocal(cierre, pais) === aLocal(cierre, "col") ? null : `En ${NOMBRE_PAIS[pais]}, hasta las ${horaDe(local)} del ${diaLargo(local)}`,
  };
}
/** Días completos que quedan, contando el del cierre. */
export function quedan(d: Dias, ahora: number): string {
  const dias = Math.round((Date.parse(d.fin) - Date.parse(aLocal(ahora, "col").slice(0, 10))) / 86_400_000);
  return dias <= 0 ? "Es el último día." : dias === 1 ? "Termina mañana." : `Quedan ${dias} días.`;
}

/** "lu•••@ejemplo.org": deja reconocer el buzón sin mostrar la dirección. */
export function correoEnmascarado(correo: string): string {
  const [nombre = "", dominio = ""] = correo.split("@");
  return `${nombre.slice(0, nombre.length > 3 ? 2 : 1)}•••@${dominio}`;
}

/** Estado del correo con los accesos. «Enviado» quiere decir que el servicio de correo lo recibió; no que alguien lo leyó. */
export const ESTADOS_CORREO = ["enviado", "por", "fallido"] as const;
export type EstadoCorreo = (typeof ESTADOS_CORREO)[number];
export const ESTADO_CORREO: Record<EstadoCorreo, { nombre: string; clase: string }> = {
  enviado: { nombre: "Enviado", clase: "chip c-si" },
  por: { nombre: "Por enviar", clase: "chip c-alerta" },
  fallido: { nombre: "No entregado", clase: "chip c-mal" },
};

/** Por qué todavía no se pueden enviar los correos. */
export const IMPEDIMENTO = {
  correo: "El envío de correos no está configurado en el servidor.",
  sin_clave: "Falta la variable ACCESOS_CLAVE en el servidor.",
  preguntas: "Faltan los textos de las dos preguntas de la fase 2. El correo invita a responderlas, así que primero hay que definirlas.",
  terminada: "El plazo de la fase 2 ya terminó. Si hace falta, amplíalo en Convocatoria › Fases.",
  confirmada: "La fase 2 ya está confirmada.",
} as const;
export type Impedimento = keyof typeof IMPEDIMENTO;

/** Datos que se pueden agregar al archivo con las respuestas. Por defecto, ninguno. */
export const DATOS_PERSONA = ["nombre", "edad", "pais", "ciudad"] as const;
export type DatoPersona = (typeof DATOS_PERSONA)[number];
export const NOMBRE_DATO_PERSONA: Record<DatoPersona, string> = { nombre: "Nombres y apellidos", edad: "Edad", pais: "País", ciudad: "Ciudad" };
