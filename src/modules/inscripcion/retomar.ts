// Pasos del formulario y paso al que lleva retomar una inscripción guardada (sin React, para poder probarlo).
import { IU } from "./config/interfaz";
import type { DefinicionPais, TextoTrato } from "./config/tipos";
import { casillasConsentimiento, erroresDelPaso, pasosVisibles, revisarBorrador, type Borrador } from "./schema";

export type PasoVista = { id: string; titulo: TextoTrato; corto: TextoTrato; descripcion?: TextoTrato; campos: string[] };

/** Pasos de la definición (el del adulto responsable solo para menores) + resumen + autorización. */
export function listaPasos(def: DefinicionPais, datos: Borrador, hoy: string): PasoVista[] {
  return [
    ...pasosVisibles(def, datos, hoy),
    { id: "resumen", titulo: IU.resumen.titulo, corto: IU.resumen.corto, descripcion: IU.resumen.descripcion, campos: [] },
    { id: "autorizacion", titulo: IU.autorizacion.titulo, corto: IU.autorizacion.corto, descripcion: IU.autorizacion.descripcion, campos: casillasConsentimiento(def, datos, hoy, 2) },
  ];
}

/** Paso al que lleva retomar: el último guardado, salvo que antes falte algo (p. ej. los datos sociodemográficos, que
 *  no se guardan en el dispositivo): entonces, el primer paso incompleto. */
export function pasoParaRetomar(def: DefinicionPais, datos: Borrador, paso: string | undefined, hoy: string): string {
  const pasos = listaPasos(def, datos, hoy);
  const i = Math.max(0, pasos.findIndex((p) => p.id === paso));
  const errores = revisarBorrador(def, datos, hoy, 2).errores;
  for (let k = 0; k < i; k++) if (Object.keys(erroresDelPaso(errores, pasos[k]!)).length) return pasos[k]!.id;
  return pasos[i]!.id;
}


/** Paso donde se muestra el aviso único de datos guardados (borrador en el servidor y avance en el dispositivo). */
export const PASO_AVISO_DATOS = "personales";
export const muestraAvisoDatos = (pasoId: string): boolean => pasoId === PASO_AVISO_DATOS;
