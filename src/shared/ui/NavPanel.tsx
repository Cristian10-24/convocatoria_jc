"use client";
// Navegación del panel: secciones con icono y, en la sección abierta, sus páginas. Se usa en el menú lateral y en el
// del celular. Con el menú contraído (CSS) queda solo el icono; el texto sigue disponible para lectores de pantalla.
import { CalendarRange, House, ListChecks, Mail, UserCog, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ICONOS = { inicio: House, inscritos: Users, convocatoria: CalendarRange, seleccion: ListChecks, correos: Mail, usuarios: UserCog } satisfies Record<string, LucideIcon>;
export type EnlacePanel = { href: string; texto: string };
export type SeccionPanel = EnlacePanel & { icono: keyof typeof ICONOS; paginas?: EnlacePanel[] };

/** Página actual: la del enlace más largo que coincide. /admin solo coincide exacto: no es el padre de las demás. */
export function paginaActual(ruta: string, secciones: SeccionPanel[]): { seccion?: SeccionPanel; href?: string } {
  const todas = secciones.flatMap((s) => [s, ...(s.paginas ?? [])].map((e) => ({ seccion: s, href: e.href })));
  return todas.filter((e) => ruta === e.href || (e.href !== "/admin" && ruta.startsWith(`${e.href}/`))).sort((a, b) => b.href.length - a.href.length)[0] ?? {};
}

export default function NavPanel({ secciones, alElegir }: { secciones: SeccionPanel[]; alElegir?: (conPaginas: boolean) => void }) {
  const actual = paginaActual(usePathname(), secciones);
  return (
    <nav className="marco-nav" aria-label="Secciones del panel">
      {secciones.map((s) => {
        const Icono = ICONOS[s.icono];
        const activa = actual.seccion?.href === s.href;
        return (
          <div key={s.href}>
            <Link href={s.href} title={s.texto} className={activa ? "marco-item is-on" : "marco-item"} onClick={() => alElegir?.(Boolean(s.paginas))}
              aria-current={activa && !s.paginas ? "page" : undefined}>
              <Icono /><span className="marco-texto">{s.texto}</span>
            </Link>
            {activa && s.paginas ? (
              <div className="marco-sub">
                {s.paginas.map((p) => (
                  <Link key={p.href} href={p.href} className={p.href === actual.href ? "is-on" : undefined} aria-current={p.href === actual.href ? "page" : undefined}
                    onClick={() => alElegir?.(false)}>
                    {p.texto}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
