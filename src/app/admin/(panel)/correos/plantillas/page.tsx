// /admin/correos/plantillas: el texto de cada correo (solo administración).
import { exigirPagina } from "@/modules/auth/servidor";
import Plantillas from "@/modules/correos/components/Plantillas";
import { listarPlantillas } from "@/modules/correos/service";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPagina("gestionar_correos");
  const { editar } = await searchParams;
  return <Plantillas fases={await listarPlantillas()} {...(typeof editar === "string" ? { abrir: editar } : {})} />;
}
