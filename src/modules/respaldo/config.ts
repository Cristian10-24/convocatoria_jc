// Copias de seguridad: qué se copia, con qué nombre y cuándo se considera que algo anda mal.

/** Colecciones que no se copian: contadores y registros de la propia app, sin valor al restaurar. */
export const EXCLUIDAS: readonly string[] = ["rateLimits", "auth_bloqueos", "auth_restablecer", "alertas_enviadas", "salud", "resp_ejecuciones", "resp_bloqueo"];

/** Carpetas del destino. Cada una lleva su regla de borrado en S3 (docs/operacion/copias-de-seguridad.md). */
export const CARPETA_FRECUENTES = "frecuentes";
export const CARPETA_DIARIAS = "diarias";
/** Días que se conserva cada una donde el borrado lo hace la app (Drive y la carpeta del equipo). */
export const DIAS_COPIAS = { [CARPETA_FRECUENTES]: 2, [CARPETA_DIARIAS]: 30 } as const;
/** Aunque estén vencidas, siempre quedan estas: si las copias se detienen varios días, no hay que quedarse sin ninguna. */
export const MINIMO_COPIAS = 3;
export const NOMBRE_COPIA = /^\d{4}-\d{2}-\d{2}[\dTZ-]*\.jcresp$/;

const diaBogota = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const nombreFrecuente = (d: Date) => `${CARPETA_FRECUENTES}/${d.toISOString().replace(/[:.]/g, "-")}.jcresp`;
/** La primera del día (hora de Bogotá) se guarda también en la carpeta de conservación larga. */
export const nombreDiaria = (d: Date) => `${CARPETA_DIARIAS}/${diaBogota(d)}.jcresp`;

/** Con una copia cada 30 minutos, más de esto sin una buena significa que se perdieron al menos dos. */
export const MAX_MINUTOS_SIN_COPIA = 75;
/** Aviso si las inscripciones bajan más de esta fracción frente a la copia anterior. */
export const CAIDA_SOSPECHOSA = 0.05;
export const COL_INSCRIPCIONES = "insc_inscripciones";
/** Días que se guarda el registro de ejecuciones. */
export const DIAS_REGISTRO = 90;
