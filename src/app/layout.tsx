// Layout raíz: fuente Outfit (next/font, servida desde el propio dominio, sin pedir a Google en cada visita),
// metadatos por defecto y URL base para las imágenes al compartir (og:image absoluta).
// Por defecto nada se indexa; las landings y el selector lo habilitan en sus propios metadatos.
// Medición: script inicial en <head> y banner de cookies, solo si hay NEXT_PUBLIC_GTM_ID.
import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import { urlSitio } from "@/shared/config/sitio";
import { Consentimiento, ScriptMedicion } from "@/shared/medicion/Medicion";
import "./globals.css";
import "@/shared/ui/sistema/index.css";

// Pesos 400 a 800 de las landings actuales, más el 300 que usa el diseño 2027 en los textos de apoyo.
const outfit = Outfit({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700", "800"], display: "swap", variable: "--font-outfit" });

export const metadata: Metadata = {
  metadataBase: new URL(urlSitio()),
  title: { default: "Convocatoria Jóvenes creaTIvos", template: "%s" },
  description: "Becas del 100 % para aprender desarrollo de software desde cero. Fundación ROFÉ · Toca una Vida.",
  robots: { index: false, follow: false },
  icons: { icon: "/logo-jc.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#e9531f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: el script de medición marca <html data-jc-pagina> antes de hidratar (solo ese atributo).
    <html lang="es" className={outfit.variable} suppressHydrationWarning>
      {/* Medición (GTM + Consent Mode): solo con NEXT_PUBLIC_GTM_ID. Ver src/shared/medicion/. */}
      <head>
        <ScriptMedicion />
      </head>
      <body>
        {/* El aviso de cookies va al inicio del <body>: se alcanza pronto con Tab (no roba el foco). */}
        <Consentimiento />
        {children}
      </body>
    </html>
  );
}
