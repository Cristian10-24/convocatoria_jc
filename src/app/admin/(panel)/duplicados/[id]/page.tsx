// /admin/duplicados/<id de una inscripción>: compara las inscripciones de su grupo. Los filtros de la lista siguen en la
// dirección, para volver a ella y para saber cuál es la siguiente. Fuera del alcance de la persona responde 404.
import { notFound } from "next/navigation";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import CompararDuplicados from "@/modules/inscripcion/components/panel/CompararDuplicados";
import { aQueryDuplicados, leerFiltrosDuplicados } from "@/modules/inscripcion/panel/filtrosDuplicados";
import { verGrupo } from "@/modules/inscripcion/panel/revision";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ params, searchParams }: Props) {
  const u = await exigirPagina("ver_inscritos");
  const alcance = alcanceDe(u);
  const filtros = leerFiltrosDuplicados(await searchParams);
  const grupo = await verGrupo(alcance, (await params).id, filtros);
  if (!grupo) notFound();
  return <CompararDuplicados grupo={grupo} query={aQueryDuplicados(filtros)} puedeDecidir={puede(u.rol, "decidir_duplicados")} />;
}
