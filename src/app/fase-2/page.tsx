// /fase-2#<permiso>: la página de quien pasó a la fase 2 (el enlace llega por correo). Página estática; no se indexa. El
// permiso va después de «#», así que no llega a los registros del servidor ni a la medición.
import type { Metadata } from "next";
import PostulanteFase2 from "@/modules/seleccion/components/PostulanteFase2";

export const metadata: Metadata = { title: "Fase 2 · Jóvenes creaTIvos", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page() {
  return <PostulanteFase2 />;
}
