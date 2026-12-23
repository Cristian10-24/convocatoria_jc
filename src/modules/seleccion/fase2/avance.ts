// En qué va cada persona de la fase 2: acceso, correo, prueba, respuestas y valoración. Todo sale de aquí para que las
// pestañas, la simulación y los archivos cuenten lo mismo. Quien está marcada como «Repetida» no cuenta.
import "server-only";
import { gente } from "../accesos/service";
import { filasAplicadas, leerCargas, type Importacion } from "../cargas";
import type { Alcance, Persona, Personas } from "../tipos";
import type { EstadoCorreo } from "./config";
import { estadoCorreo } from "./envio";
import { leerCorreos, leerEnvios } from "./repository";
import { valoraciones, type Valoracion } from "./valoraciones";

export type FilaPuntaje = { inscripcion: string; puntos: number };
export type Avance = {
  p: Persona;
  comparte: boolean;
  /** null: no tiene acceso. */
  correo: EstadoCorreo | null;
  puntos: number | null;
  /** Cuándo envió las respuestas. */
  respondio: number | null;
  valoracion: Valoracion | null;
};

/** Último puntaje importado de cada persona (o de una). */
export async function puntajes(inscripcion?: string, cargas?: Importacion[]): Promise<Map<string, { puntos: number; en: number }>> {
  const filas = await filasAplicadas<FilaPuntaje>("resultados", cargas ?? (await leerCargas("resultados")), ["puntos"], inscripcion);
  return new Map(filas.map((f) => [f.inscripcion, { puntos: f.puntos, en: f.carga.creadoEn.getTime() }]));
}

export async function leerAvance(fuente: Personas, alcance: Alcance): Promise<Avance[]> {
  const [{ personas, accesos }, correos, envios, puntos, valores] = await Promise.all([gente(fuente, alcance), leerCorreos(), leerEnvios(), puntajes(), valoraciones()]);
  return personas.filter((p) => p.estado !== "repetida").map((fila) => {
    const p: Persona = fila, acceso = accesos.get(p.id), respondio = envios.get(p.id) ?? null;
    return {
      p, comparte: fila.comparte, correo: acceso ? estadoCorreo(correos.get(p.id), acceso.importacion) : null, puntos: puntos.get(p.id)?.puntos ?? null, respondio,
      valoracion: respondio === null ? null : (valores.get(p.id) ?? null),
    };
  });
}
