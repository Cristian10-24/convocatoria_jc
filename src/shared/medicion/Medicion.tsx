// Medición en el layout raíz: script inicial (en <head>) y banner de cookies. Sin NEXT_PUBLIC_GTM_ID válido no se
// dibuja nada: ni script, ni banner, ni dataLayer. Se resuelve en el build, así las páginas siguen estáticas.
import { entorno } from "@/shared/config/env";
import BannerConsentimiento from "./BannerConsentimiento";
import { esIdGtm } from "./eventos";
import { scriptInicial } from "./scriptInicial";

/** ID de GTM si es válido; si no, undefined (no se mide nada). */
export function idGtm(): string | undefined {
  const id = entorno().NEXT_PUBLIC_GTM_ID;
  return esIdGtm(id) ? id : undefined;
}

export const hayMedicion = (): boolean => !!idGtm();

/** Va dentro de <head>. */
export function ScriptMedicion() {
  const id = idGtm();
  if (!id) return null;
  return <script id="jc-medicion" dangerouslySetInnerHTML={{ __html: scriptInicial(id) }} />;
}

/** Va al final de <body>. */
export function Consentimiento() {
  return hayMedicion() ? <BannerConsentimiento /> : null;
}
