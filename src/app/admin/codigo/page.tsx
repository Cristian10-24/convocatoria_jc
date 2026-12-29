// /admin/codigo: segundo paso del ingreso. Sin un pase vigente vuelve al login.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import FormularioCodigo from "@/modules/auth/components/FormularioCodigo";
import { metadataAcceso } from "@/modules/auth/components/PaginaLogin";
import { RUTA_LOGIN } from "@/modules/auth/config/acceso";
import { TEXTOS_SEGUNDO } from "@/modules/auth/config/textosSegundo";
import { paseVigente } from "@/modules/auth/segundo/service";
import { nombreCookiePase } from "@/modules/auth/sesion";

export const metadata = metadataAcceso(TEXTOS_SEGUNDO.tituloCodigo);

export default async function Page() {
  if (!(await paseVigente((await cookies()).get(nombreCookiePase())?.value))) redirect(RUTA_LOGIN);
  return <FormularioCodigo />;
}
