// Textos y límites de los accesos a la prueba (fase 2). Los usan la pantalla y el servidor.

/** Vercel no recibe más de 4,5 MB por petición. Una lista de 15.000 personas pesa cerca de 1 MB. */
export const MAX_ARCHIVO = 4 * 1024 * 1024;
export const MAX_FILAS = 20_000;
export const MAX_COLUMNAS = 40;
export const TAM_PAGINA_ACCESOS = 50;

export const DATOS = ["numero", "usuario", "clave", "enlace"] as const;
export type Dato = (typeof DATOS)[number];
export const NOMBRE_DATO: Record<Dato, string> = { numero: "Número de inscripción", usuario: "Usuario", clave: "Contraseña", enlace: "Enlace para entrar" };

/** Datos que se pueden agregar a la lista. Siempre van número de inscripción, nombres, apellidos y correo. */
export const EXTRAS = ["documento", "nacimiento", "whatsapp", "pais", "ciudad", "fase"] as const;
export type Extra = (typeof EXTRAS)[number];
export const NOMBRE_EXTRA: Record<Extra, string> = {
  documento: "Documento de identidad", nacimiento: "Fecha de nacimiento", whatsapp: "WhatsApp", pais: "País", ciudad: "Ciudad", fase: "Fase en la que va",
};
export const EXTRAS_DEFECTO: readonly Extra[] = ["pais", "ciudad", "fase"];

export const ESTADOS = ["con", "sin", "repetida"] as const;
export type EstadoAcceso = (typeof ESTADOS)[number];
export const ESTADO_ACCESO: Record<EstadoAcceso, { nombre: string; varios: string; clase: string }> = {
  con: { nombre: "Con acceso", varios: "Con acceso", clase: "chip c-si" },
  sin: { nombre: "Sin acceso", varios: "Sin acceso", clase: "chip c-alerta" },
  repetida: { nombre: "Repetida", varios: "Repetidas", clase: "chip c-alerta" },
};

export const TIPOS_PROBLEMA = ["lista", "repetida", "usuario", "datos"] as const;
export type TipoProblema = (typeof TIPOS_PROBLEMA)[number];
export const NOMBRE_PROBLEMA: Record<TipoProblema, string> = {
  lista: "No están en la lista", repetida: "Personas repetidas", usuario: "Usuario en dos personas", datos: "Datos incompletos",
};

export const ERROR_ARCHIVO = {
  muy_grande: "El archivo pesa más de 4 MB.",
  formato: "No pudimos leer el archivo. Guárdalo como Excel (.xlsx) o CSV (.csv) y súbelo otra vez.",
  vacio: "El archivo no tiene filas con datos.",
  muchas_filas: "El archivo tiene más de 20.000 filas o más de 40 columnas.",
} as const;
export type ErrorArchivo = keyof typeof ERROR_ARCHIVO;

/** Solo https, sin usuario ni contraseña dentro de la dirección. */
export function enlaceValido(texto: string): boolean {
  if (texto.length > 500 || /\s/.test(texto)) return false;
  try {
    const u = new URL(texto);
    return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password;
  } catch {
    return false;
  }
}
