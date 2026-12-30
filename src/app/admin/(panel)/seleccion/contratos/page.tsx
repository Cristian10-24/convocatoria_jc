// /admin/seleccion/contratos: en qué va cada contrato y la lista de espera. Todos los roles del panel lo ven con sus países.
import { fuenteContratos, permisosContratos } from "@/app/_datos/contratos";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import Contratos from "@/modules/contratos/components/Contratos";
import { leerFiltros } from "@/modules/contratos/filtros";

export const metadata = { title: "Contratos" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [u, p] = await Promise.all([exigirPagina("ver_inscritos"), searchParams]);
  return <Contratos fuente={fuenteContratos} alcance={alcanceDe(u)} filtros={leerFiltros(p)} permisos={permisosContratos(u.rol)} yo={u.nombre} />;
}
