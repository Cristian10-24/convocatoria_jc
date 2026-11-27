// /admin/inscritos/<id>: detalle. Fuera del alcance del usuario responde 404, igual que si no existiera.
import { notFound } from "next/navigation";
import { alcanceDe } from "@/modules/auth/permisos";
import { puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import { correosDeInscripcion } from "@/modules/inscripcion/correo/service";
import DetalleInscrito from "@/modules/inscripcion/components/panel/DetalleInscrito";
import { buscarInscripcion } from "@/modules/inscripcion/panel/consultas";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirPagina("ver_inscritos");
  const alcance = alcanceDe(u);
  const doc = await buscarInscripcion(alcance, (await params).id);
  if (!doc) notFound();
  const correos = await correosDeInscripcion(doc._id);
  return <DetalleInscrito doc={doc} verSensibles={alcance.verSensibles} correos={correos} puedeReenviar={puede(u.rol, "reenviar_correos")} />;
}
