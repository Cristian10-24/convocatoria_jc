// Marco de todas las páginas del panel (menos el login). Sin sesión redirige al login.
// Cada página vuelve a exigir la sesión y su permiso: el layout no siempre se re-ejecuta al navegar entre páginas.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import MarcoPanel from "@/shared/ui/MarcoPanel";
import type { SeccionPanel } from "@/shared/ui/NavPanel";
import { COOKIE_MENU, COOKIE_TEMA, leerTema } from "@/shared/ui/panel/preferencias";
import { RUTA_CUENTA } from "@/modules/auth/config/acceso";
import { NOMBRE_ROL } from "@/modules/auth/config/roles";
import BotonSalir from "@/modules/auth/components/BotonSalir";
import { puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";

export const metadata: Metadata = { title: "Panel · Jóvenes creaTIvos", robots: { index: false, follow: false } };

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const u = await exigirPagina("ver_panel");
  const galletas = await cookies();
  const secciones: SeccionPanel[] = [
    { href: "/admin", texto: "Inicio", icono: "inicio", paginas: [{ href: "/admin", texto: "Resumen" }, { href: "/admin/estadisticas", texto: "Estadísticas" }] },
    {
      href: "/admin/inscritos", texto: "Inscritos", icono: "inscritos",
      paginas: [
        { href: "/admin/inscritos", texto: "Todos" },
        { href: "/admin/incompletas", texto: "Incompletas" },
        { href: "/admin/duplicados", texto: "Posibles duplicados" },
        { href: "/admin/embudo", texto: "Embudo" },
      ],
    },
    { href: "/admin/seleccion/fase-1", texto: "Selección", icono: "seleccion", paginas: [{ href: "/admin/seleccion/fase-1", texto: "Fase 1" }, { href: "/admin/seleccion/fase-2", texto: "Fase 2" }, { href: "/admin/seleccion/entrevistas", texto: "Entrevistas" }, { href: "/admin/seleccion/final", texto: "Selección final" }, { href: "/admin/seleccion/contratos", texto: "Contratos" }] },
    ...(puede(u.rol, "gestionar_correos")
      ? [{ href: "/admin/correos", texto: "Correos", icono: "correos" as const, paginas: [{ href: "/admin/correos", texto: "Envíos" }, { href: "/admin/correos/plantillas", texto: "Plantillas" }] }]
      : []),
    ...(puede(u.rol, "configurar_convocatoria")
      ? [{ href: "/admin/paises", texto: "Convocatoria", icono: "convocatoria" as const, paginas: [{ href: "/admin/paises", texto: "Países y fechas" }, { href: "/admin/ciudades", texto: "Ciudades" }, { href: "/admin/fases", texto: "Fases" }, { href: "/admin/formulario", texto: "Formulario" }] }]
      : []),
    ...(puede(u.rol, "gestionar_usuarios") ? [{ href: "/admin/usuarios", texto: "Usuarios", icono: "usuarios" as const }] : []),
  ];
  return (
    <MarcoPanel secciones={secciones} nombre={u.nombre} rol={NOMBRE_ROL[u.rol]} salir={<BotonSalir />} rutaCuenta={RUTA_CUENTA}
      temaInicial={leerTema(galletas.get(COOKIE_TEMA)?.value)} contraidoInicial={galletas.get(COOKIE_MENU)?.value === "contraido"}>
      {children}
    </MarcoPanel>
  );
}
