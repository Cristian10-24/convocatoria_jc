// /admin: Inicio. En qué va la convocatoria y qué tiene por hacer cada quien, según su rol y sus países.
import { datosInicio } from "@/app/_datos/inicio";
import { puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import Inicio from "@/modules/inicio/Inicio";
import { FASES } from "@/modules/paises/textos";

export default async function Page() {
  const u = await exigirPagina("ver_panel");
  return <Inicio nombre={u.nombre.split(" ")[0]!} vista={await datosInicio(u)} administra={puede(u.rol, "configurar_convocatoria")} estados={FASES} />;
}
