// /admin/seleccion/fase-2: accesos, seguimiento, preguntas, simulación y resultado. Todos los roles ven lo de sus países;
// coordinación revisa y decide; solo administración mueve archivos, envía correos y ve las credenciales.
import { fuentesFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import { leerFiltrosAccesos } from "@/modules/seleccion/accesos/filtros";
import Fase2 from "@/modules/seleccion/components/Fase2";
import { leerFiltrosFase2 } from "@/modules/seleccion/fase2/filtros";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [u, p] = await Promise.all([exigirPagina("ver_inscritos"), searchParams]);
  return <Fase2 fuentes={fuentesFase2} alcance={alcanceDe(u)} filtros={leerFiltrosFase2(p)} accesos={leerFiltrosAccesos(p)}
    permisos={{ gestiona: puede(u.rol, "gestionar_fase2"), archivos: puede(u.rol, "gestionar_accesos"), exporta: puede(u.rol, "exportar") }} />;
}
