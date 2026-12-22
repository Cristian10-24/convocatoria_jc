// Preferencias visuales del panel (modo claro u oscuro y menú contraído). Van en cookies de /admin, no en
// localStorage, para que el servidor dibuje el panel ya con ellas, sin parpadeo. No guardan datos de la persona.
export const COOKIE_TEMA = "jc_panel_tema";
export const COOKIE_MENU = "jc_panel_menu";

export type Tema = "claro" | "oscuro";
/** Sin elección guardada se sigue el modo del dispositivo. */
export const leerTema = (v: string | undefined): Tema | undefined => (v === "claro" || v === "oscuro" ? v : undefined);

export function guardarPreferencia(nombre: string, valor: string): void {
  document.cookie = `${nombre}=${valor}; path=/admin; max-age=31536000; samesite=lax`;
}
