// Marco visual común de los correos (manual de marca Jóvenes creaTIvos, DE-004-M v02): banner, título, cuerpo y pie
// gris. HTML de correo "a la antigua": tablas, estilos en línea y bgcolor, sin flex ni grid (Outlook y Gmail los
// ignoran). Contenedor de 680 px de máximo y 100 % en el celular. Cada correo arma solo su contenido.
//
// Imágenes en public/correo/ (PNG a 2x, se generan con `npm run correo:banner`). Siempre con URL absoluta (APP_URL),
// width, height y alt: el correo tiene que entenderse aunque no carguen.
// Modo oscuro: se declara solo modo claro (Apple Mail no invierte) y todo color va también en bgcolor, así Gmail lo
// invierte parejo. El banner trae su propio fondo blanco y los íconos su círculo: no desaparecen.
import { urlSitio } from "@/shared/config/sitio";

/** Colores del manual (5.7) más dos grises neutros para el pie y el texto secundario. */
export const COLORES = {
  azul: "#0C175D",
  naranja: "#F7972B",
  durazno: "#F6C486",
  negro: "#000000",
  blanco: "#FFFFFF",
  grisFondo: "#F2F2F2",
  grisTexto: "#5F5F5F",
} as const;

/** Century Gothic: alternativa del manual a Gilroy (sin licencia). Arial/Helvetica donde no está instalada. */
export const FUENTE = "'Century Gothic', Arial, Helvetica, sans-serif";

export const IMAGENES = {
  banner: { ruta: "/correo/banner-2027.png", ancho: 680, alto: 260, alt: "Jóvenes creaTIvos 2027 · Fundación ROFÉ" },
  redes: { Instagram: "/correo/red-instagram.png", YouTube: "/correo/red-youtube.png", LinkedIn: "/correo/red-linkedin.png" },
} as const;

export const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Escapa el texto y pinta el "TI" de "creaTIvos" en naranja (en títulos, cuerpo y pie). */
export const conMarca = (t: string) => escapar(t).replace(/creaTIvos/g, `crea<span style="color:${COLORES.naranja};">TI</span>vos`);

const P = `margin:0 0 16px;font-family:${FUENTE};font-size:16px;line-height:24px;color:${COLORES.negro};text-align:left;`;

/** Párrafo. Recibe HTML ya armado (usa conMarca/fuerte para el texto). */
export const parrafo = (html: string) => `<p style="${P}">${html}</p>`;
export const fuerte = (t: string) => `<strong style="font-weight:700;">${conMarca(t)}</strong>`;

/** Recuadro del número de inscripción: centrado, grande y seleccionable (texto, no imagen). */
export const destacado = (rotulo: string, valor: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;border-collapse:separate;">` +
  `<tr><td align="center" bgcolor="${COLORES.blanco}" style="border:2px solid ${COLORES.durazno};border-radius:12px;padding:18px 12px;">` +
  `<div style="font-family:${FUENTE};font-size:12px;line-height:16px;letter-spacing:1px;text-transform:uppercase;color:${COLORES.grisTexto};">${escapar(rotulo)}</div>` +
  `<div class="jc-numero" style="font-family:${FUENTE};font-size:30px;line-height:38px;font-weight:700;letter-spacing:2px;color:${COLORES.azul};margin-top:6px;">${escapar(valor)}</div>` +
  `</td></tr></table>`;

/** Recuadro con datos cortos (usuario, contraseña). El valor va en letra de ancho fijo: así no se confunden l, I y 1. */
export const recuadroDatos = (filas: readonly (readonly [string, string])[]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;border-collapse:separate;">` +
  `<tr><td bgcolor="${COLORES.blanco}" style="border:2px solid ${COLORES.durazno};border-radius:12px;padding:14px 18px;">` +
  filas
    .map(
      ([rotulo, valor]) =>
        `<div style="font-family:${FUENTE};font-size:16px;line-height:28px;color:${COLORES.negro};text-align:left;">${escapar(rotulo)}: ` +
        `<strong style="font-family:Consolas,'Courier New',monospace;font-size:17px;color:${COLORES.azul};word-break:break-all;">${escapar(valor)}</strong></div>`,
    )
    .join("") +
  `</td></tr></table>`;

/** Enlace dentro de un párrafo. */
export const enlaceTexto = (texto: string, href: string) => `<a href="${escapar(href)}" target="_blank" style="color:${COLORES.azul};font-weight:700;text-decoration:underline;">${escapar(texto)}</a>`;

export const subtitulo = (t: string) =>
  `<h2 style="margin:8px 0 14px;font-family:${FUENTE};font-size:18px;line-height:24px;font-weight:700;color:${COLORES.azul};text-align:left;">${conMarca(t)}</h2>`;

/** Pasos numerados: una fila de tabla por paso, con el número en un círculo naranja (Outlook no respeta <ol>). */
export const pasos = (items: string[]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px;">` +
  items
    .map(
      (t, i) =>
        `<tr><td width="38" valign="top" style="padding:0 0 14px;">` +
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="26" height="26" align="center" valign="middle" bgcolor="${COLORES.naranja}" style="width:26px;height:26px;border-radius:13px;font-family:${FUENTE};font-size:14px;line-height:26px;font-weight:700;color:${COLORES.azul};">${i + 1}</td></tr></table>` +
        `</td><td valign="top" style="padding:2px 0 14px;font-family:${FUENTE};font-size:16px;line-height:24px;color:${COLORES.negro};text-align:left;">${conMarca(t)}</td></tr>`,
    )
    .join("") +
  `</table>`;

/** Botón píldora "a prueba de Outlook": tabla con fondo y relleno; el enlace ocupa toda la celda. */
export const boton = (texto: string, href: string) =>
  `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto 8px;">` +
  `<tr><td align="center" bgcolor="${COLORES.azul}" style="border-radius:999px;">` +
  `<a href="${escapar(href)}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:${FUENTE};font-size:16px;line-height:20px;font-weight:700;color:${COLORES.blanco};text-decoration:none;border-radius:999px;">${escapar(texto)}</a>` +
  `</td></tr></table>`;

export type Red = { nombre: keyof typeof IMAGENES.redes; url?: string };

export type Pie = {
  /** "+57 322 433 77 76". Si falta, no se muestra. */
  telefono?: string;
  correo: string;
  /** "Si tienes alguna inquietud…" (según el trato). */
  inquietud?: string;
  redes?: readonly Red[];
  /** Línea legal pequeña (texto plano; "creaTIvos" sale con el TI en naranja). */
  legal: string;
  /** Texto del enlace a /privacidad. Sin él, no se muestra el enlace. */
  privacidad?: string;
  /** Enlace para no recibir más correos de este tipo (recordatorios). */
  baja?: { texto: string; url: string };
};

export type Marco = {
  /** Título grande, centrado y en azul. También va como texto: el correo se entiende aunque no cargue el banner. */
  titulo: string;
  /** Texto de vista previa (oculto; los clientes lo muestran junto al asunto). */
  resumen: string;
  /** Contenido ya armado con las funciones de arriba. */
  cuerpo: string;
  pie: Pie;
};

function pieHtml(p: Pie, sitio: string): string {
  const linea = (html: string, tam = 13, extra = "") =>
    `<p style="margin:0 0 8px;font-family:${FUENTE};font-size:${tam}px;line-height:${tam + 7}px;color:${COLORES.grisTexto};text-align:center;${extra}">${html}</p>`;
  const redes = (p.redes ?? []).filter((r) => r.url);
  const iconos = redes.length
    ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:6px auto 14px;"><tr>` +
      redes
        .map(
          (r) =>
            `<td style="padding:0 6px;"><a href="${escapar(r.url!)}" target="_blank" style="text-decoration:none;"><img src="${escapar(sitio + IMAGENES.redes[r.nombre])}" width="28" height="28" alt="${escapar(r.nombre)}" style="display:block;border:0;width:28px;height:28px;"></a></td>`,
        )
        .join("") +
      `</tr></table>`
    : "";
  const enlace = (href: string, texto: string) => `<a href="${escapar(href)}" target="_blank" style="color:${COLORES.azul};font-weight:700;text-decoration:underline;">${escapar(texto)}</a>`;
  return (
    linea(`<strong style="color:${COLORES.azul};">${conMarca("Jóvenes creaTIvos")}</strong>${p.telefono ? ` / ${escapar(p.telefono)}` : ""}`) +
    linea(enlace(`mailto:${p.correo}`, p.correo)) +
    (p.inquietud ? linea(escapar(p.inquietud)) : "") +
    iconos +
    linea(`${conMarca(p.legal)}${p.privacidad ? ` ${enlace(`${sitio}/privacidad`, p.privacidad)}` : ""}`, 11, p.baja ? "margin:0 0 8px;" : "margin:0;") +
    (p.baja ? linea(enlace(p.baja.url, p.baja.texto), 11, "margin:0;") : "")
  );
}

/** Documento HTML completo del correo. */
export function marcoHtml({ titulo, resumen, cuerpo, pie }: Marco, sitio = urlSitio()): string {
  const b = IMAGENES.banner;
  return `<!doctype html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapar(titulo)}</title>
<style>
  body { margin:0; padding:0; }
  a { color:${COLORES.azul}; }
  @media (max-width: 600px) {
    .jc-px { padding-left:24px !important; padding-right:24px !important; }
    .jc-titulo { font-size:24px !important; line-height:30px !important; }
    .jc-numero { font-size:22px !important; line-height:30px !important; letter-spacing:0.5px !important; }
  }
</style>
</head>
<body bgcolor="${COLORES.blanco}" style="margin:0;padding:0;background:${COLORES.blanco};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;color:transparent;">${escapar(resumen)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORES.blanco}" style="background:${COLORES.blanco};">
<tr><td align="center" style="padding:0;">
<!--[if mso]><table role="presentation" width="680" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:680px;width:100%;">
<tr><td style="padding:0;">
<a href="${escapar(sitio)}" target="_blank" style="text-decoration:none;"><img src="${escapar(sitio + b.ruta)}" width="${b.ancho}" height="${b.alto}" alt="${escapar(b.alt)}" style="display:block;border:0;width:100%;max-width:${b.ancho}px;height:auto;font-family:${FUENTE};font-size:16px;color:${COLORES.azul};"></a>
</td></tr>
<tr><td class="jc-px" style="padding:0 40px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="#E3E3E3" style="height:1px;line-height:1px;font-size:0;">&nbsp;</td></tr></table></td></tr>
<tr><td class="jc-px" style="padding:32px 40px 8px;">
<h1 class="jc-titulo" style="margin:0 0 24px;font-family:${FUENTE};font-size:28px;line-height:34px;font-weight:700;color:${COLORES.azul};text-align:center;">${conMarca(titulo)}</h1>
${cuerpo}
</td></tr>
<tr><td class="jc-px" bgcolor="${COLORES.grisFondo}" style="background:${COLORES.grisFondo};padding:28px 40px;">
${pieHtml(pie, sitio)}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

/** Pie del texto plano (mismo contenido que el del HTML, sin colores). */
export function pieTexto(p: Pie, sitio = urlSitio()): string {
  const redes = (p.redes ?? []).filter((r) => r.url).map((r) => `${r.nombre}: ${r.url}`);
  return [
    "",
    "--",
    `Jóvenes creaTIvos${p.telefono ? ` / ${p.telefono}` : ""}`,
    p.correo,
    ...(p.inquietud ? [p.inquietud] : []),
    ...redes,
    "",
    p.legal,
    ...(p.privacidad ? [`${p.privacidad}: ${sitio}/privacidad`] : []),
    ...(p.baja ? [`${p.baja.texto}: ${p.baja.url}`] : []),
  ].join("\n");
}
