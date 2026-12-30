// Lo que «Correos» necesita de la selección y de las inscripciones. Un módulo no importa de otro: `src/app/_datos/correos.ts`
// conecta esta interfaz.
import type { Fase } from "@/shared/config/fases";
import type { PaisSlug } from "@/shared/config/paises";
import type { Extras, Datos } from "@/shared/correos/armar";
import type { Clave, Texto } from "@/shared/correos/plantillas";

export type Persona = { id: string; radicado: string; nombre: string; pais: PaisSlug; ciudad: string };
export type Destinatario = Persona & { para: string; datos: Datos; /** De qué trata, si puede cambiar (la cita). Con otra, se le escribe de nuevo. */ sobre?: string };
/** `en`: cuándo salió, o cuándo falló. */
export type Registro = { estado: "enviado" | "fallido" | "enviando"; en: number; envios: number; lote: string; error?: string; /** De la dirección a la que se envió. */ huella?: string; sobre?: string };
export type Fuera = { motivo: string; personas: Persona[] };
export type Bloqueo = { titulo: string; detalle: string; enlace?: { href: string; texto: string } };
export type Contexto = { texto: Texto; fecha: string | null };
export type Canal = {
  /** false: todavía no se sabe a quién le toca. */
  decidido: boolean;
  bloqueo?: Bloqueo;
  lista: Destinatario[];
  fuera: Fuera[];
  /** Los correos que ya tenían su propio registro (accesos e inscripciones sin terminar) lo conservan. */
  propio?: { registros: Map<string, Registro>; enviar(id: string, lote: string, por: string, c: Contexto): Promise<boolean | null> };
  extras?(d: Destinatario, ahora: number): Extras;
  /** Se puede repetir, con este tiempo entre uno y otro. */
  cadaMs?: number;
  /** La dirección viene de otro lado: no se corrige desde el seguimiento. */
  ajena?: boolean;
  /** Se pregunta justo antes de cada correo. null: ya no le toca. `falla`: no se puede enviar, y por qué. */
  antes?(d: Destinatario): Promise<Extras | { falla: string } | null>;
};
export type Fuente = (clave: Clave, fases: readonly Fase[], c: Contexto, ahora: number) => Promise<Canal>;
export type Actor = { id: string; nombre: string };
