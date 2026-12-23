// Archivos de resultados y de valoraciones: qué columnas llevan, qué opciones hay y cómo se nombran los problemas. Lo usan el
// asistente y el servidor.
export const TIPOS_ARCHIVO = ["resultados", "valoraciones"] as const;
export type TipoArchivo = (typeof TIPOS_ARCHIVO)[number];
export const esTipoArchivo = (t: string): t is TipoArchivo => (TIPOS_ARCHIVO as readonly string[]).includes(t);

type Columna = { id: string; nombre: string; pista: RegExp; opcional?: boolean };
export const COLUMNAS: Record<TipoArchivo, readonly Columna[]> = {
  resultados: [
    { id: "persona", nombre: "Persona: número, documento o usuario", pista: /numero de inscripcion|n[o°º.]* ?(de )?inscripcion|radicado|^inscripcion$|codigo externo|usuario|^user|documento/ },
    { id: "puntaje", nombre: "Puntaje", pista: /puntaje|puntuacion|^puntos|^nota|score|resultado/ },
  ],
  valoraciones: [
    { id: "persona", nombre: "Persona: número o documento", pista: /numero de inscripcion|n[o°º.]* ?(de )?inscripcion|radicado|^inscripcion$|documento/ },
    { id: "cumple", nombre: "Cumple: sí o no", pista: /^cumple\??$|^valoracion$/ },
    { id: "motivo", nombre: "Motivo (opcional)", pista: /^motivo$|^razon$/, opcional: true },
  ],
};

/** La única decisión que se toma al revisar cada archivo. La primera es la que viene puesta. */
export const OPCIONES: Record<TipoArchivo, readonly { id: string; nombre: string }[]> = {
  resultados: [{ id: "ultima", nombre: "Usar la última que aparece en el archivo" }, { id: "alta", nombre: "Usar el puntaje más alto" }, { id: "no", nombre: "No importar ninguna" }],
  valoraciones: [{ id: "dejar", nombre: "Dejar lo que puso el equipo" }, { id: "cambiar", nombre: "Usar lo que dice el archivo" }],
};

export const TIPOS_FALLA = ["lista", "repetida", "valor"] as const;
export type TipoFalla = (typeof TIPOS_FALLA)[number];
export const NOMBRE_FALLA: Record<TipoArchivo, Record<TipoFalla, string>> = {
  resultados: { lista: "No encontradas", repetida: "Repetidas", valor: "Puntaje inválido" },
  valoraciones: { lista: "No encontradas", repetida: "Repetidas", valor: "No es sí ni no" },
};
export type Falla = { fila: number; persona: string; valor: string; tipo: TipoFalla; motivo: string; /** Qué se hará con la fila. */ accion: string };

/** Columna de cada dato. `null`: el archivo no trae ese dato opcional. */
export type RelacionArchivo = { columnas: Record<string, number | null>; /** Puntaje más alto posible en la plataforma. */ maximo?: number };
export type RevisionArchivo = {
  total: number;
  /** Filas que entran. */
  entran: number;
  cifras: { nombre: string; valor: number; color?: "bien" | "mal" }[];
  fallas: Falla[];
  /** Cuántas personas tienen la decisión de `OPCIONES` por tomar. */
  porDecidir: number;
  resumen: [string, string][];
  huella: string;
};
export const MAX_MOTIVO = 300;
