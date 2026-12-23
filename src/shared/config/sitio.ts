// URL pública del sitio. Se usa en metadatos (og:image, canonical), robots.txt y sitemap.xml.
// No usa env.ts porque también la necesitan archivos que corren en el build sin variables de servidor.

export const URL_POR_DEFECTO = "https://convocatoria.tocaunavida.org";

/** APP_URL sin barra final; si falta o no es válida, el subdominio por defecto. */
export function urlSitio(): string {
  const valor = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (!valor) return URL_POR_DEFECTO;
  try {
    return new URL(valor).origin;
  } catch {
    return URL_POR_DEFECTO;
  }
}

/** Canal único de contacto de todo el sitio (dudas y derechos sobre los datos): pie, legales, confirmación y errores. */
export const CONTACTO = { correo: "jovenescreativos@tocaunavida.org", telefono: "+57 322 433 77 76" } as const;

/** Redes de la Fundación: las usan el pie de las landings y el de los correos. Sin `url`, el enlace queda pendiente. */
export const REDES_FUNDACION: ReadonlyArray<{ nombre: "Instagram" | "YouTube" | "LinkedIn"; url?: string }> = [
  { nombre: "Instagram", url: "https://www.instagram.com/tocaunavida/" },
  { nombre: "YouTube", url: "https://www.youtube.com/channel/UCnb0QeYM_z_91NcTkjjm3SQ" },
  { nombre: "LinkedIn", url: "https://www.linkedin.com/company/tocaunavida/" },
];
