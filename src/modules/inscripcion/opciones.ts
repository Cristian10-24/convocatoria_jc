// Opciones de cada pregunta en un país. Las usan el validador, el formulario y el panel. Funciones puras.
import {
  AUTONOMIA, CONDICIONES_LABORALES, CONOCIMIENTO, ELEMENTOS, EMPRENDIMIENTO, ESTRATO, HORAS, INGLES, NUCLEO, OTRAS_POSTULACIONES,
  RELACION_ACUDIENTE, SERVICIOS, SI_NO, VIVIENDA,
} from "./config/preguntas";
import type { DefinicionPais, Opcion } from "./config/tipos";

/** Opciones de una pregunta en un país, o undefined si es de texto libre. */
export function opcionesDe(def: DefinicionPais, campo: string): Opcion[] | undefined {
  const { config: cfg, opciones: ops } = def;
  const propias = def.listas?.[campo] ?? def.extras?.[campo]?.opciones;
  if (propias) return propias;
  switch (campo) {
    case "sede": return cfg.sedes.map((s) => ({ id: s.id, etiqueta: s.nombre }));
    case "tipoDocumento": return cfg.tiposDocumento;
    case "grado": return cfg.grados;
    case "acudienteRelacion": return RELACION_ACUDIENTE;
    case "internet": case "aplicoAntes": case "seleccionadoAntes": return SI_NO;
    case "computadora": return ops.computadora;
    case "autonomia": return AUTONOMIA;
    case "horas": return HORAS;
    case "ocupacion": return ops.ocupacion;
    case "emprendimiento": return EMPRENDIMIENTO;
    case "laboral": return CONDICIONES_LABORALES;
    case "otrasPostulaciones": return OTRAS_POSTULACIONES;
    case "genero": return ops.genero;
    case "poblaciones": return ops.poblaciones;
    case "ingresos": return ops.ingresos;
    case "talla": return ops.tallas;
    case "vivienda": return VIVIENDA;
    case "estrato": return ESTRATO;
    case "nucleo": return NUCLEO;
    case "elementos": return ELEMENTOS;
    case "servicios": return SERVICIOS;
    case "conocimiento": return CONOCIMIENTO;
    case "ingles": return INGLES;
    case "canal": return ops.canales;
    default: return undefined;
  }
}

/** Las que se aceptan: las que se ofrecen y las que se retiraron desde el panel (quien ya las eligió conserva su respuesta). */
export const opcionesAceptadas = (def: DefinicionPais, campo: string): Opcion[] => [...(opcionesDe(def, campo) ?? []), ...(def.retiradas?.[campo] ?? [])];

/** ¿Se puede dejar sin responder? */
export const esOpcional = (def: DefinicionPais, campo: string): boolean =>
  !(def.obligatoria?.[campo] ?? !(campo === "laboral" || campo === "lenguajes" || (campo === "talla" && !def.reglas.tallaObligatoria)));
