// /admin/seleccion/fase-1: criterios, simulación y resultado. Administración y coordinación trabajan aquí; consulta solo mira.
import { fuentesFase1 } from "@/app/_datos/fase1";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import Fase1 from "@/modules/seleccion/components/Fase1";
import { leerFiltrosFase1 } from "@/modules/seleccion/fase1/filtros";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await exigirPagina("ver_inscritos");
  return <Fase1 fuentes={fuentesFase1} alcance={alcanceDe(u)} filtros={leerFiltrosFase1(await searchParams)} gestiona={puede(u.rol, "gestionar_fase1")} exporta={puede(u.rol, "exportar")} />;
}
