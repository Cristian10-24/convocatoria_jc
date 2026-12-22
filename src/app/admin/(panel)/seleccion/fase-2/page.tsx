// /admin/seleccion/fase-2: accesos a la prueba. Todos los roles ven quién tiene acceso en sus países; solo administración
// descarga la lista, carga los accesos y ve las credenciales.
import { personas } from "@/app/_datos/personas";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import { leerFiltrosAccesos } from "@/modules/seleccion/accesos/filtros";
import ListaAccesos from "@/modules/seleccion/components/ListaAccesos";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await exigirPagina("ver_inscritos");
  return <ListaAccesos personas={personas} alcance={alcanceDe(u)} filtros={leerFiltrosAccesos(await searchParams)} gestiona={puede(u.rol, "gestionar_accesos")} />;
}
