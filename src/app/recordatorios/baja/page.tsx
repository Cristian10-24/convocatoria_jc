// /recordatorios/baja?t=<token>: «No quiero recibir más recordatorios». Pide confirmar con un botón (un escáner de
// correo que abre el enlace no da de baja a nadie). Página estática; no se indexa.
import type { Metadata } from "next";
import BajaRecordatorios from "@/modules/inscripcion/components/BajaRecordatorios";

export const metadata: Metadata = { title: "Recordatorios · Jóvenes creaTIvos", robots: { index: false, follow: false } };

export default function Page() {
  return <BajaRecordatorios />;
}
