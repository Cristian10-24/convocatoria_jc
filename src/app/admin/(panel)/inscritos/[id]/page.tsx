// /admin/inscritos/<id>: detalle. Fuera del alcance del usuario responde 404, igual que si no existiera.
import { notFound } from "next/navigation";
import { alcanceDe } from "@/modules/auth/permisos";
import { puede } from "@/modules/auth/permisos";
import { exigirPagina } from "@/modules/auth/servidor";
import { correosDeInscripcion } from "@/modules/inscripcion/correo/service";
import DetalleInscrito from "@/modules/inscripcion/components/panel/DetalleInscrito";
import { leerFormularios } from "@/modules/inscripcion/formulario/leer";
import { buscarInscripcion } from "@/modules/inscripcion/panel/consultas";
import { repetidasEntre } from "@/modules/inscripcion/panel/decisiones";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirPagina("ver_inscritos");
  const alcance = alcanceDe(u);
  const doc = await buscarInscripcion(alcance, (await params).id);
  if (!doc) notFound();
  const id = doc._id.toHexString();
  const [correos, repetidas, formularios] = await Promise.all([correosDeInscripcion(doc._id), repetidasEntre([id]), leerFormularios()]);
  return <DetalleInscrito doc={doc} verSensibles={alcance.verSensibles} correos={correos} puedeReenviar={puede(u.rol, "reenviar_correos")} repetida={repetidas.has(id)} formularios={formularios} />;
}
