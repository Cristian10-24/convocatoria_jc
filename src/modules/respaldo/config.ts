// Copias de seguridad: qué se copia, con qué nombre y cuándo se considera que algo anda mal.

/** Colecciones que no se copian: contadores y registros de la propia app, sin valor al restaurar. */
export const EXCLUIDAS: readonly string[] = ["rateLimits", "auth_bloqueos", "auth_restablecer", "alertas_enviadas", "salud", "resp_ejecuciones", "resp_bloqueo"];

/** Carpetas del destino. Cada una lleva su regla de borrado en S3 (docs/operacion/copias-de-seguridad.md). */
export const CARPETA_FRECUENTES = "frecuentes";
export const CARPETA_DIARIAS = "diarias";

/** Con una copia cada 30 minutos, más de esto sin una buena significa que se perdieron al menos dos. */
export const MAX_MINUTOS_SIN_COPIA = 75;
/** Aviso si las inscripciones bajan más de esta fracción frente a la copia anterior. */
export const CAIDA_SOSPECHOSA = 0.05;
export const COL_INSCRIPCIONES = "insc_inscripciones";
/** Días que se guarda el registro de ejecuciones. */
export const DIAS_REGISTRO = 90;
