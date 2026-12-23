// /admin/seleccion/fase-2/valoraciones: carga del sí o no de las respuestas, analizadas por fuera (solo administración).
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { exigirPagina } from "@/modules/auth/servidor";
import { ultimaDescarga } from "@/modules/seleccion/accesos/repository";
import SubirArchivo from "@/modules/seleccion/components/SubirArchivo";
import "@/modules/seleccion/components/seleccion.css";

export default async function Page() {
  await exigirPagina("gestionar_accesos");
  const d = await ultimaDescarga("respuestas");
  return (
    <>
      <div>
        <Link className="btn btn-texto" href="/admin/seleccion/fase-2?vista=preguntas"><ArrowLeft />Volver a Fase 2</Link>
        <div className="t-cab"><div><h1>Subir valoraciones</h1><p>Trae un sí o un no por persona, según lo que respondió en las dos preguntas.</p></div></div>
      </div>
      <SubirArchivo tipo="valoraciones" nota={d ? `Última descarga: ${fechaHora(aLocal(d.creadoEn.getTime(), "col"))}.` : "Todavía no se han descargado las respuestas."} />
    </>
  );
}
