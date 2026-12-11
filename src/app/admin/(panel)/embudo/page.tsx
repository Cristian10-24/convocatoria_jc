// /admin/embudo: embudo del formulario con el seguimiento propio. Mismos roles y alcance por país que el tablero.
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import EmbudoPanel from "@/modules/inscripcion/components/panel/EmbudoPanel";
import { leerFiltrosEmbudo } from "@/modules/inscripcion/panel/embudo";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await exigirPagina("ver_panel");
  return <EmbudoPanel alcance={alcanceDe(u)} filtros={leerFiltrosEmbudo(await searchParams)} />;
}
