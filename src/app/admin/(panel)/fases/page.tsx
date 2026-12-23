// /admin/fases: fechas, orden y requisitos de cada fase (solo administración; para los demás, 404).
import { exigirPagina } from "@/modules/auth/servidor";
import Fases from "@/modules/fases/components/Fases";
import { vistaFases } from "@/modules/fases/service";

export default async function Page() {
  await exigirPagina("configurar_convocatoria");
  return <Fases vista={await vistaFases()} />;
}
