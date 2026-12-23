// Alertas para el equipo técnico: qué se avisa, con qué texto y cada cuánto se puede repetir la misma.
// Los textos nunca llevan datos de inscritos: solo qué falló y qué revisar.

export type TextoAlerta = { asunto: string; revisar: string; cadaMin: number };

export const ALERTAS = {
  inscripcion_error: {
    asunto: "Fallan envíos de inscripciones",
    revisar: "Hay inscripciones que respondieron con error. Quien envió conserva sus respuestas y puede reintentar. Revisa el estado de MongoDB Atlas y los registros de Vercel.",
    cadaMin: 15,
  },
  pais_no_disponible: {
    asunto: "El formulario de un país no carga",
    revisar: "La definición de ese país tiene un error y no recibe inscripciones. Los demás países siguen funcionando. Revisa el último despliegue.",
    cadaMin: 15,
  },
  turnstile_config: {
    asunto: "Falta la clave de Turnstile: no entra ninguna inscripción",
    revisar: "Agrega TURNSTILE_SECRET_KEY en las variables de Vercel y vuelve a desplegar.",
    cadaMin: 15,
  },
  turnstile_red: {
    asunto: "No se puede verificar Turnstile: se rechazan inscripciones",
    revisar: "Cloudflare no respondió a tiempo. Quien envió conserva sus respuestas y puede reintentar. Revisa www.cloudflarestatus.com.",
    cadaMin: 15,
  },
  correo_fallido: {
    asunto: "Fallan correos de confirmación",
    revisar: "La inscripción quedó guardada, pero su correo no salió después de varios intentos. Revisa la cuota y el estado de Amazon SES; luego se puede reenviar desde el panel.",
    cadaMin: 60,
  },
  accesos_fallidos: {
    asunto: "No sale el correo con los accesos de la fase 2",
    revisar: "Una persona pidió otra vez su usuario y su contraseña y el correo no salió. Revisa la cuota y el estado de Amazon SES, y la variable ACCESOS_CLAVE. Luego se puede reenviar desde Fase 2 › Accesos.",
    cadaMin: 60,
  },
  respaldo_fallido: {
    asunto: "Falló la copia de seguridad",
    revisar: "La última copia no se completó. Revisa los permisos y el estado del destino, y el error de abajo.",
    cadaMin: 60,
  },
  respaldo_sospechoso: {
    asunto: "La copia de seguridad tiene menos inscripciones que la anterior",
    revisar: "Puede ser un borrado masivo. Antes de hacer nada más, confirma cuántas inscripciones muestra el panel y conserva las copias anteriores.",
    cadaMin: 60,
  },
} as const satisfies Record<string, TextoAlerta>;

export type CodigoAlerta = keyof typeof ALERTAS;
