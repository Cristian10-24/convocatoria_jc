// Marco visual común de los correos: colores de marca, logo alojado en el propio dominio y pie de contacto.
// HTML de correo "a la antigua" (tablas, estilos en línea, ancho máximo 600 px) porque Outlook y Gmail ignoran
// casi todo el CSS moderno. Cada correo arma solo su contenido; este archivo no lleva textos de un trámite.
import { CONTACTO, urlSitio } from "@/shared/config/sitio";

export const COLORES = { durazno: "#fdf8f4", naranja: "#e9531f", marino: "#1c2a7a", sol: "#ffc845", tinta: "#1d1b2c", gris: "#5b5a6b", borde: "#eadfd6" } as const;

/** Logo del correo: PNG liviano servido por el propio sitio (Gmail y Outlook no muestran SVG ni WebP). */
export const RUTA_LOGO = "/correo/logo-jc.png";

export const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const FUENTE = "'Outfit', 'Segoe UI', Helvetica, Arial, sans-serif";

/** Párrafo con estilo del correo. El texto se escapa; para negritas usa `fuerte()` dentro de `html`. */
export const parrafo = (html: string) => `<p style="margin:0 0 16px;font-family:${FUENTE};font-size:16px;line-height:1.55;color:${COLORES.tinta};">${html}</p>`;
export const fuerte = (t: string) => `<strong style="color:${COLORES.marino};">${escapar(t)}</strong>`;

/** Recuadro destacado (p. ej. el número de inscripción). */
export const destacado = (rotulo: string, valor: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td style="background:${COLORES.durazno};border:1px solid ${COLORES.borde};border-left:4px solid ${COLORES.naranja};border-radius:8px;padding:16px 20px;font-family:${FUENTE};">` +
  `<div style="font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:${COLORES.gris};">${escapar(rotulo)}</div>` +
  `<div style="font-size:24px;font-weight:700;color:${COLORES.marino};letter-spacing:.02em;margin-top:4px;">${escapar(valor)}</div></td></tr></table>`;

/** Lista numerada simple (los clientes de correo respetan <ol> con estilos en línea). */
export const lista = (items: string[]) =>
  `<ol style="margin:0 0 20px;padding-left:22px;font-family:${FUENTE};font-size:16px;line-height:1.55;color:${COLORES.tinta};">${items.map((i) => `<li style="margin:0 0 8px;">${escapar(i)}</li>`).join("")}</ol>`;

export const subtitulo = (t: string) => `<h2 style="margin:8px 0 12px;font-family:${FUENTE};font-size:18px;line-height:1.3;color:${COLORES.marino};">${escapar(t)}</h2>`;

/** Botón "a prueba de Outlook" (tabla con fondo). */
export const boton = (texto: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td style="background:${COLORES.naranja};border-radius:999px;"><a href="${escapar(href)}" style="display:inline-block;padding:12px 24px;font-family:${FUENTE};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${escapar(texto)}</a></td></tr></table>`;

export type Marco = {
  /** Título del documento y encabezado grande. */
  titulo: string;
  /** Texto corto que los clientes muestran junto al asunto (no se ve dentro del correo). */
  resumen: string;
  /** Contenido ya armado con las funciones de arriba. */
  cuerpo: string;
  /** Línea final del pie (p. ej. por qué recibe el correo). */
  pie: string;
  /** Invitación a escribir, según el trato: "¿Dudas? Escribinos a" / "¿Dudas? Escríbenos a". */
  dudas?: string;
};

/** Documento HTML completo del correo. */
export function marcoHtml({ titulo, resumen, cuerpo, pie, dudas = "¿Dudas? Escríbenos a" }: Marco, sitio = urlSitio()): string {
  const contacto = CONTACTO.correo;
  return `<!doctype html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${escapar(titulo)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORES.durazno};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapar(resumen)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORES.durazno};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;border:1px solid ${COLORES.borde};">
<tr><td style="height:6px;background:${COLORES.naranja};border-radius:16px 16px 0 0;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:28px 24px 8px;">
<a href="${escapar(sitio)}" style="text-decoration:none;"><img src="${escapar(sitio + RUTA_LOGO)}" width="88" height="78" alt="Jóvenes creaTIvos" style="display:block;border:0;width:88px;height:auto;"></a>
</td></tr>
<tr><td style="padding:8px 28px 4px;">
<h1 style="margin:0 0 20px;font-family:${FUENTE};font-size:26px;line-height:1.25;color:${COLORES.marino};text-align:center;">${escapar(titulo)}</h1>
${cuerpo}
</td></tr>
<tr><td style="padding:20px 28px 28px;border-top:1px solid ${COLORES.borde};">
<p style="margin:0 0 8px;font-family:${FUENTE};font-size:14px;line-height:1.5;color:${COLORES.gris};">${escapar(dudas)} <a href="mailto:${contacto}" style="color:${COLORES.naranja};font-weight:700;">${contacto}</a>.</p>
<p style="margin:0;font-family:${FUENTE};font-size:12px;line-height:1.5;color:${COLORES.gris};">${escapar(pie)}</p>
<p style="margin:8px 0 0;font-family:${FUENTE};font-size:12px;line-height:1.5;color:${COLORES.gris};">Fundación ROFÉ · Jóvenes creaTIvos</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** Pie del texto plano (mismo contenido que el del HTML). */
export const pieTexto = (pie: string) => `\n--\n${pie}\nContacto: ${CONTACTO.correo}\nFundación ROFÉ · Jóvenes creaTIvos`;
