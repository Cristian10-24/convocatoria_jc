// /admin/segundo-paso: activar el segundo paso. Fuera del grupo (panel): su layout manda aquí a quien debe activarlo.
import { redirect } from "next/navigation";
import ActivarSegundo from "@/modules/auth/components/ActivarSegundo";
import { metadataAcceso } from "@/modules/auth/components/PaginaLogin";
import { RUTA_CAMBIO, RUTA_CUENTA, RUTA_LOGIN } from "@/modules/auth/config/acceso";
import { TEXTOS_SEGUNDO } from "@/modules/auth/config/textosSegundo";
import { usuarioActual } from "@/modules/auth/servidor";

export const metadata = metadataAcceso(TEXTOS_SEGUNDO.titulo);

export default async function Page() {
  const u = await usuarioActual();
  if (!u) redirect(RUTA_LOGIN);
  if (u.debeCambiarClave) redirect(RUTA_CAMBIO);
  if (u.segundoPaso) redirect(RUTA_CUENTA);
  return <ActivarSegundo obligatorio={!!u.debeActivarSegundo} />;
}
