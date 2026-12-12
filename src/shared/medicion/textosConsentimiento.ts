// Textos del aviso de cookies y del panel de preferencias (diseño aprobado «Aviso de cookies, Jóvenes creaTIvos 2027»).
// Voseo en Uruguay y tuteo en los demás países. Se cambian aquí, sin tocar los componentes.
export type Trato = "tu" | "vos";
export type Txt = string | { tu: string; vos: string };
export const txtC = (x: Txt, trato: Trato) => (typeof x === "string" ? x : x[trato]);

export const TEXTOS_CONSENTIMIENTO = {
  titulo: "Tu privacidad es importante",
  /** Escritorio. */
  cuerpo: {
    tu: "En Fundación ROFÉ utilizamos cookies propias y de terceros para garantizar el funcionamiento de nuestra plataforma. Con tu autorización, también podemos analizar tu navegación y medir nuestras campañas de difusión. Puedes elegir qué cookies permitir sin afectar tu inscripción.",
    vos: "En Fundación ROFÉ utilizamos cookies propias y de terceros para garantizar el funcionamiento de nuestra plataforma. Con tu autorización, también podemos analizar tu navegación y medir nuestras campañas de difusión. Podés elegir qué cookies permitir sin afectar tu inscripción.",
  },
  /** Celular: versión corta, para no pasar de un tercio de la pantalla. */
  cuerpoCorto: {
    tu: "En Fundación ROFÉ usamos cookies propias y de terceros para que la plataforma funcione. Con tu autorización, también medimos la navegación y nuestras campañas. Puedes elegir sin afectar tu inscripción.",
    vos: "En Fundación ROFÉ usamos cookies propias y de terceros para que la plataforma funcione. Con tu autorización, también medimos la navegación y nuestras campañas. Podés elegir sin afectar tu inscripción.",
  },
  politica: "Política de cookies",
  aceptarTodas: "Aceptar todas",
  soloNecesarias: "Solo necesarias",
  configurar: "Configurar preferencias",
  guardar: "Guardar preferencias",
  tituloPanel: "Preferencias de cookies",
  cerrar: "Cerrar sin guardar",
  introPanel: {
    tu: "Elige qué cookies permitir. Las necesarias están siempre activas porque sin ellas la plataforma no funciona; las demás quedan apagadas hasta que las actives. Tu inscripción funciona igual, elijas lo que elijas, y puedes cambiar tu elección cuando quieras desde «Preferencias de cookies», al pie de la página.",
    vos: "Elegí qué cookies permitir. Las necesarias están siempre activas porque sin ellas la plataforma no funciona; las demás quedan apagadas hasta que las actives. Tu inscripción funciona igual, elijas lo que elijas, y podés cambiar tu elección cuando quieras desde «Preferencias de cookies», al pie de la página.",
  },
  siempreActivas: "Siempre activas",
  activadas: "Activadas",
  desactivadas: "Desactivadas",
  verCookies: "Ver cookies",
  ocultarCookies: "Ocultar cookies",
  columnas: { nombre: "Cookie o almacenamiento", de: "De quién", para: "Para qué", dura: "Cuánto dura" },
  guardado: "Guardamos tu elección de cookies",
  categorias: {
    necesarias: {
      nombre: "Necesarias",
      texto: {
        tu: "Hacen que la plataforma funcione y sea segura, y recuerdan qué cookies elegiste. El avance del formulario se guarda en tu dispositivo para que puedas retomarlo si cierras la página por error.",
        vos: "Hacen que la plataforma funcione y sea segura, y recuerdan qué cookies elegiste. El avance del formulario se guarda en tu dispositivo para que puedas retomarlo si cerrás la página por error.",
      },
      nota: "La medición del avance por pasos del formulario es propia y anónima: no usa cookies ni identifica a nadie.",
    },
    analitica: {
      nombre: "Analítica",
      texto: "Nos muestran cómo llegan las personas a la convocatoria y por qué páginas navegan, para mejorarla. Usamos Google Analytics.",
    },
    publicidad: {
      nombre: "Publicidad",
      texto: "Miden qué anuncios de Facebook e Instagram funcionan y nos permiten mostrar la convocatoria a quien empezó la inscripción y no la terminó. Usamos Meta.",
      nota: {
        tu: "Si las activas, al completar la inscripción también avisamos a Meta desde nuestro servidor (IP, navegador, país y sede), nunca con tus datos del formulario.",
        vos: "Si las activás, al completar la inscripción también avisamos a Meta desde nuestro servidor (IP, navegador, país y sede), nunca con tus datos del formulario.",
      },
    },
  },
} as const;
