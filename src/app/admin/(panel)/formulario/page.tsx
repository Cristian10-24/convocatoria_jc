// /admin/formulario: las preguntas de la inscripción (solo administración; para los demás, 404).
import { criterios } from "@/app/_datos/formulario";
import { exigirPagina } from "@/modules/auth/servidor";
import Formulario from "@/modules/inscripcion/components/panel/formulario/Formulario";
import { vistaFormulario } from "@/modules/inscripcion/formulario/service";

export default async function Page() {
  await exigirPagina("configurar_convocatoria");
  return <Formulario vista={await vistaFormulario(criterios)} />;
}
