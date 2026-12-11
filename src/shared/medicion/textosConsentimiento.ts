// Textos del banner de cookies (tú / vos según el país de la página). Se cambian aquí, sin tocar el componente.
export type Trato = "tu" | "vos";
type Txt = string | { tu: string; vos: string };
export const txtC = (x: Txt, trato: Trato) => (typeof x === "string" ? x : x[trato]);

export const TEXTOS_CONSENTIMIENTO = {
  titulo: "Tu privacidad",
  cuerpo: {
    tu: "Usamos cookies esenciales para que el sitio y el formulario funcionen. Con tu permiso, también usamos cookies de analítica (Google Analytics) para mejorar la convocatoria y de publicidad (Meta) para medir nuestras campañas. Nunca les enviamos lo que escribes en el formulario. Puedes cambiar tu elección cuando quieras desde «Preferencias de cookies».",
    vos: "Usamos cookies esenciales para que el sitio y el formulario funcionen. Con tu permiso, también usamos cookies de analítica (Google Analytics) para mejorar la convocatoria y de publicidad (Meta) para medir nuestras campañas. Nunca les enviamos lo que escribís en el formulario. Podés cambiar tu elección cuando quieras desde «Preferencias de cookies».",
  },
  politica: "Política de privacidad",
  aceptarTodas: "Aceptar todas",
  rechazar: "Rechazar opcionales",
  configurar: "Configurar",
  guardar: "Guardar selección",
  tituloConfigurar: "Preferencias de cookies",
  categorias: {
    esenciales: {
      nombre: "Esenciales",
      estado: "Siempre activas",
      texto: "Hacen funcionar el sitio y el formulario: seguridad y verificación anti-bots, guardado de tu avance y una medición propia y anónima del avance por pasos, que no usa cookies.",
    },
    analitica: {
      nombre: "Analítica",
      texto: { tu: "Google Analytics: nos dice cómo llegas y por dónde navegas, para mejorar la convocatoria. Desactivada hasta que la actives.", vos: "Google Analytics: nos dice cómo llegás y por dónde navegás, para mejorar la convocatoria. Desactivada hasta que la actives." },
    },
    publicidad: {
      nombre: "Publicidad",
      texto: "Meta (Facebook e Instagram): mide qué anuncios funcionan y nos permite mostrar la convocatoria a quien no terminó su inscripción. Desactivada hasta que la actives.",
    },
  },
} as const;
