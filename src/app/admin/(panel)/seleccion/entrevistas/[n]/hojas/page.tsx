// /admin/seleccion/entrevistas/:n/hojas: las hojas para calificar en papel. La del Soporte lleva correo y celular.
import { redirect } from "next/navigation";
import { fuenteEntrevistas, numero } from "@/app/_datos/entrevistas";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import HojasEquipo from "@/modules/entrevistas/components/HojasEquipo";
import { RUTA } from "@/modules/entrevistas/components/ruta";
import { hojasEquipo, leerQue } from "@/modules/entrevistas/imprimir";
import type { Crudo } from "@/modules/entrevistas/filtros";

export default async function Page({ params, searchParams }: { params: Promise<{ n: string }>; searchParams: Promise<Crudo> }) {
  const [u, { n }, p] = await Promise.all([exigirPagina("organizar_entrevistas"), params, searchParams]), r = await hojasEquipo(fuenteEntrevistas, alcanceDe(u), numero(n), leerQue(p));
  if (!r) redirect(RUTA);
  return <HojasEquipo n={r.j.n} paneles={r.j.paneles.length} total={r.j.paneles.filter((x) => x.turnos.some((t) => t.length)).length * 4} q={r.q} hojas={r.hojas} aviso={r.aviso} />;
}
