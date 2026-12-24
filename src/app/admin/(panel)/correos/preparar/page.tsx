// /admin/correos/preparar?envio=f1-no: asistente de un envío (solo administración).
import { notFound } from "next/navigation";
import { exigirPagina } from "@/modules/auth/servidor";
import Preparar from "@/modules/correos/components/Preparar";
import { opcionesEnvio, prepararEnvio, TAMANO_TANDA } from "@/modules/correos/service";
import { fuenteCorreos } from "@/app/_datos/correos";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await exigirPagina("gestionar_correos"), { envio } = await searchParams;
  const [d, opciones] = await Promise.all([prepararEnvio(fuenteCorreos(), String(envio)), opcionesEnvio()]);
  if (!d) notFound();
  return <Preparar key={d.plantilla.clave} d={d} opciones={opciones} miCorreo={u.correo ?? null} tanda={TAMANO_TANDA} />;
}
