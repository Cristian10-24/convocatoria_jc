// /admin/correos: envíos de cada fase (solo administración; para los demás, 404).
import { exigirPagina } from "@/modules/auth/servidor";
import Envios from "@/modules/correos/components/Envios";
import { listarEnvios } from "@/modules/correos/service";
import { fuenteCorreos } from "@/app/_datos/correos";

export default async function Page() {
  await exigirPagina("gestionar_correos");
  return <Envios {...await listarEnvios(fuenteCorreos())} />;
}
