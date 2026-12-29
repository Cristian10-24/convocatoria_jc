// /admin/jurado/:n: la tabla de puntuación. Si no está en ese equipo, vuelve a su lista.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { fuenteJurado, numero } from "@/app/_datos/entrevistas";
import { marcoJurado } from "@/app/_datos/marcoJurado";
import { RUTA_JURADO } from "@/modules/auth/config/acceso";
import { exigirPagina } from "@/modules/auth/servidor";
import Tabla from "@/modules/entrevistas/components/Tabla";
import { cuando, NOMBRE_PUESTO, nombrePanel } from "@/modules/entrevistas/config";
import { verTabla } from "@/modules/entrevistas/jurado";

export const metadata: Metadata = { title: "Mi tabla · Jóvenes creaTIvos", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ n: string }> }) {
  const [u, { n }] = await Promise.all([exigirPagina("calificar_entrevistas"), params]), t = await verTabla(fuenteJurado, u.id, numero(n));
  if (!t) redirect(RUTA_JURADO);
  return marcoJurado({ titulo: `${t.codigo} · ${nombrePanel(t.p)}`, detalle: cuando(t), nombre: u.nombre, papel: NOMBRE_PUESTO[t.puesto] }, <Tabla key={`${t.n}${t.puesto}`} inicial={t} yo={u.id} nombre={u.nombre} />);
}
