// /admin/seleccion/fase-2/subir: carga del archivo con los accesos a la prueba (solo administración).
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { exigirPagina } from "@/modules/auth/servidor";
import { ultimaDescarga } from "@/modules/seleccion/accesos/repository";
import SubirAccesos from "@/modules/seleccion/components/SubirAccesos";
import "@/modules/seleccion/components/seleccion.css";

export default async function Page() {
  await exigirPagina("gestionar_accesos");
  const d = await ultimaDescarga();
  return (
    <>
      <div>
        <Link className="btn btn-texto" href="/admin/seleccion/fase-2?vista=accesos"><ArrowLeft />Accesos a la prueba</Link>
        <div className="t-cab"><div><h1>Subir accesos</h1><p>Trae el usuario, la contraseña y el enlace de cada persona para entrar a la prueba.</p></div></div>
      </div>
      <SubirAccesos ultimaDescarga={d ? `Última lista descargada: ${fechaHora(aLocal(d.creadoEn.getTime(), "col"))}` : "Todavía no se ha descargado la lista."} />
    </>
  );
}
