// /admin/jurado: las jornadas del jurado que tiene la sesión. Fuera del grupo (panel): no lleva el menú.
import type { Metadata } from "next";
import { fuenteJurado } from "@/app/_datos/entrevistas";
import { marcoJurado } from "@/app/_datos/marcoJurado";
import { exigirPagina } from "@/modules/auth/servidor";
import MisJornadas from "@/modules/entrevistas/components/MisJornadas";
import { diaLargo, mayuscula } from "@/modules/entrevistas/config";
import { verMisJornadas } from "@/modules/entrevistas/jurado";

export const metadata: Metadata = { title: "Mis jornadas · Jóvenes creaTIvos", robots: { index: false, follow: false } };

export default async function Page() {
  const u = await exigirPagina("calificar_entrevistas"), { jornadas, org, hoy } = await verMisJornadas(fuenteJurado, u.id);
  return marcoJurado({ titulo: "Mis jornadas", detalle: mayuscula(diaLargo(hoy)), nombre: u.nombre, papel: org || "Jurado" }, <MisJornadas jornadas={jornadas} yo={u.id} />);
}
