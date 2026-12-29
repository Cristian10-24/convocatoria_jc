// /admin/seleccion/entrevistas: las jornadas. Todos los roles del panel las ven con sus países; organizan Administración, Dirección
// y Coordinación. Los jurados no entran aquí: tienen /admin/jurado.
import { fuenteEntrevistas, permisosEntrevistas } from "@/app/_datos/entrevistas";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import Entrevistas from "@/modules/entrevistas/components/Entrevistas";
import { leerFiltros, type Crudo } from "@/modules/entrevistas/filtros";

export default async function Page({ searchParams }: { searchParams: Promise<Crudo> }) {
  const [u, p] = await Promise.all([exigirPagina("ver_inscritos"), searchParams]);
  return <Entrevistas fuente={fuenteEntrevistas} alcance={alcanceDe(u)} filtros={leerFiltros(p)} permisos={permisosEntrevistas(u.rol)} />;
}
