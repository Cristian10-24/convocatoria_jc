// /admin/paises: abrir, pausar, cerrar y programar el formulario de cada país (solo administración; para los demás, 404).
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import { conteosPorPais } from "@/modules/inscripcion/panel/consultas";
import PaisesFechas from "@/modules/paises/components/PaisesFechas";
import { vistaPaises } from "@/modules/paises/service";

export default async function Page() {
  const u = await exigirPagina("configurar_convocatoria");
  const [vista, conteos] = await Promise.all([vistaPaises(), conteosPorPais(alcanceDe(u))]);
  return <PaisesFechas vista={vista} conteos={conteos} />;
}
