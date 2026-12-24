// /admin/ciudades: las ciudades que se pueden elegir en el formulario de cada país (solo administración; para los demás, 404).
import { exigirPagina } from "@/modules/auth/servidor";
import { vistaCiudades } from "@/modules/inscripcion/ciudades/service";
import Ciudades from "@/modules/inscripcion/components/panel/ciudades/Ciudades";

export default async function Page() {
  await exigirPagina("configurar_convocatoria");
  return <Ciudades vista={await vistaCiudades()} />;
}
