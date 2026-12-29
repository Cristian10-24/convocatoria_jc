// /admin/seleccion/final: fórmula, cupos y resultado por ciudad. Todos los roles del panel lo ven con sus países; lo cambian
// Administración, Dirección y Coordinación.
import { fuenteFinal, permisosFinal } from "@/app/_datos/final";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import Final from "@/modules/final/components/Final";
import { leerFiltros } from "@/modules/final/filtros";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [u, p] = await Promise.all([exigirPagina("ver_inscritos"), searchParams]);
  return <Final fuente={fuenteFinal} alcance={alcanceDe(u)} filtros={leerFiltros(p)} permisos={{ ...permisosFinal(u.rol), exporta: puede(u.rol, "exportar"), correos: puede(u.rol, "gestionar_correos") }} />;
}
