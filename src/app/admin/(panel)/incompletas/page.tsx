// /admin/incompletas: inscripciones que empezaron (desde Datos personales) y no terminaron, con recordatorios.
// Datos de contacto: exige "ver_inscritos"; alcance por país en el servidor.
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import ListaIncompletas from "@/modules/inscripcion/components/panel/ListaIncompletas";
import { leerFiltrosIncompletas } from "@/modules/inscripcion/borradores/filtros";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await exigirPagina("ver_inscritos");
  const p = await searchParams;
  return <ListaIncompletas alcance={alcanceDe(u)} filtros={leerFiltrosIncompletas(p)} consulta={new URLSearchParams(Object.entries(p).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString()} puedeEnviar={puede(u.rol, "enviar_recordatorios")} puedeExportar={puede(u.rol, "exportar")} />;
}
