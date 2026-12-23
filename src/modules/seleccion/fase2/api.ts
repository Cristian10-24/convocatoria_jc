// Lo que se cruza entre la página del postulante y el servidor. El usuario y la contraseña no están aquí: van solo por correo.
import type { PaisSlug } from "@/shared/config/paises";
import type { Fechas, Momento, Trato } from "./config";
import type { Respuestas } from "./repository";

export type Acceso =
  /** Todavía no se le envían, o se le está preparando otro. */
  | { estado: "en_camino" }
  | { estado: "enviado"; enlace: string; enviadoEn: number; /** Desde cuándo puede pedirlos otra vez. */ otroDesde: number };
export type VistaFase2 = {
  /** Distingue lo que cada persona escribe en un mismo dispositivo. No identifica a nadie. */
  clave: string;
  nombre: string;
  pais: PaisSlug;
  trato: Trato;
  /** Enmascarado. */
  correo: string;
  momento: Momento;
  fechas: Fechas;
  quedan: string;
  acceso: Acceso;
  abrioLaPrueba: boolean;
  /** Cuándo se cargó su resultado. */
  pruebaRealizada: number | null;
  preguntas: string[] | null;
  respuestas: Respuestas | null;
  guardadoEn: number | null;
  enviadasEn: number | null;
};
export type EstadoFase2 =
  | { tipo: "abierto"; vista: VistaFase2; /** Permiso renovado para esta visita. */ pase: string }
  | { tipo: "vencido"; correo: string; momento: Momento; fechas: Fechas; trato: Trato }
  | { tipo: "no_valido" };
export type { Respuestas };
