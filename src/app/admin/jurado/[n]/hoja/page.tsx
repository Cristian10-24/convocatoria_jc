// /admin/jurado/:n/hoja: su hoja para calificar en papel.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { fuenteJurado, numero } from "@/app/_datos/entrevistas";
import { marcoJurado } from "@/app/_datos/marcoJurado";
import { RUTA_JURADO } from "@/modules/auth/config/acceso";
import { exigirPagina } from "@/modules/auth/servidor";
import HojaDelJurado from "@/modules/entrevistas/components/HojaDelJurado";
import { cuando, NOMBRE_PUESTO, nombrePanel } from "@/modules/entrevistas/config";
import { hojaJurado } from "@/modules/entrevistas/imprimir";

export const metadata: Metadata = { title: "Mi hoja · Jóvenes creaTIvos", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ n: string }> }) {
  const [u, { n }] = await Promise.all([exigirPagina("calificar_entrevistas"), params]), r = await hojaJurado(fuenteJurado, u.id, numero(n));
  if (!r) redirect(RUTA_JURADO);
  return marcoJurado({ titulo: `${r.j.codigo} · ${nombrePanel(r.q.panel)}`, detalle: cuando(r.j), nombre: u.nombre, papel: NOMBRE_PUESTO[r.puesto] }, <HojaDelJurado n={r.j.n} hoja={r.hojas[0]!} aviso={r.aviso} />);
}
