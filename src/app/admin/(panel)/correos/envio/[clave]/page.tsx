// /admin/correos/envio/f1-no: seguimiento de un envío (solo administración).
import { notFound } from "next/navigation";
import { exigirPagina } from "@/modules/auth/servidor";
import Seguimiento from "@/modules/correos/components/Seguimiento";
import { verSeguimiento } from "@/modules/correos/service";
import { fuenteCorreos } from "@/app/_datos/correos";

export default async function Page({ params }: { params: Promise<{ clave: string }> }) {
  await exigirPagina("gestionar_correos");
  const d = await verSeguimiento(fuenteCorreos(), (await params).clave);
  if (!d) notFound();
  return <Seguimiento d={d} />;
}
