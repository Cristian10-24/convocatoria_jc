// /admin/seleccion/entrevistas/:n: una jornada. Si no existe o es de otro país, vuelve a la lista.
import { redirect } from "next/navigation";
import { fuenteEntrevistas, numero, permisosEntrevistas } from "@/app/_datos/entrevistas";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import Jornada from "@/modules/entrevistas/components/Jornada";
import { RUTA } from "@/modules/entrevistas/components/ruta";
import { leerFiltros, type Crudo } from "@/modules/entrevistas/filtros";

export default async function Page({ params, searchParams }: { params: Promise<{ n: string }>; searchParams: Promise<Crudo> }) {
  const [u, { n }, p] = await Promise.all([exigirPagina("ver_inscritos"), params, searchParams]);
  const vista = await Jornada({ fuente: fuenteEntrevistas, alcance: alcanceDe(u), n: numero(n), filtros: leerFiltros(p), permisos: permisosEntrevistas(u.rol) });
  return vista ?? redirect(RUTA);
}
