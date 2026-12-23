// /admin/inscritos/<id>?ver=&de=: ficha de una persona. Fuera del alcance del usuario responde 404, igual que si no existiera.
import { notFound } from "next/navigation";
import { datosFicha } from "@/app/_datos/ficha";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import { leerComentarios } from "@/modules/ficha/comentarios";
import Ficha from "@/modules/ficha/components/Ficha";
import { leerFicha } from "@/modules/ficha/config";
import { buscarInscripcion } from "@/modules/inscripcion/panel/consultas";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ params, searchParams }: Props) {
  const u = await exigirPagina("ver_inscritos");
  const doc = await buscarInscripcion(alcanceDe(u), (await params).id);
  if (!doc) notFound();
  const [ficha, comentarios] = await Promise.all([datosFicha(u, doc), leerComentarios(doc._id.toHexString())]);
  return <Ficha ficha={ficha} comentarios={comentarios} {...leerFicha(await searchParams)} />;
}
