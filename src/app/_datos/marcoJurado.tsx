// El marco de las páginas del jurado, con el botón de salir de auth y el modo claro u oscuro que eligió.
import "server-only";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import BotonSalir from "@/modules/auth/components/BotonSalir";
import MarcoJurado from "@/modules/entrevistas/components/MarcoJurado";
import { COOKIE_TEMA, leerTema } from "@/shared/ui/panel/preferencias";

export async function marcoJurado(x: { titulo: string; detalle: string; nombre: string; papel: string }, children: ReactNode) {
  return <MarcoJurado {...x} temaInicial={leerTema((await cookies()).get(COOKIE_TEMA)?.value)} salir={<BotonSalir clase="btn-ico" />}>{children}</MarcoJurado>;
}
