// /mi-inscripcion#<token>: la inscripción de quien pidió verla (enlace del correo, 30 minutos). Página estática; no se indexa.
import type { Metadata } from "next";
import MiInscripcion from "@/modules/inscripcion/components/MiInscripcion";

export const metadata: Metadata = { title: "Mi inscripción · Jóvenes creaTIvos", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page() {
  return <MiInscripcion />;
}
