// /admin/duplicados: grupos de inscripciones que comparten datos. Todos los roles los consultan; solo administración decide.
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import ListaDuplicados from "@/modules/inscripcion/components/panel/ListaDuplicados";
import { leerFiltrosDuplicados } from "@/modules/inscripcion/panel/filtrosDuplicados";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await exigirPagina("ver_inscritos");
  return <ListaDuplicados alcance={alcanceDe(u)} filtros={leerFiltrosDuplicados(await searchParams)} puedeDecidir={puede(u.rol, "decidir_duplicados")} />;
}
