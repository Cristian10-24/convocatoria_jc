// /admin/seleccion/fase-2/resultados: carga de los puntajes de la prueba (solo administración).
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { exigirPagina } from "@/modules/auth/servidor";
import SubirArchivo from "@/modules/seleccion/components/SubirArchivo";
import { ultimaCarga } from "@/modules/seleccion/fase2/service";
import "@/modules/seleccion/components/seleccion.css";

export default async function Page() {
  await exigirPagina("gestionar_accesos");
  const u = await ultimaCarga("resultados");
  return (
    <>
      <div>
        <Link className="btn btn-texto" href="/admin/seleccion/fase-2?vista=seguimiento"><ArrowLeft />Volver a Fase 2</Link>
        <div className="t-cab"><div><h1>Importar resultados</h1><p>Trae los puntajes de la prueba desde un archivo.</p></div></div>
      </div>
      <SubirArchivo tipo="resultados" nota={u ? `Última importación: ${fechaHora(aLocal(u.en, "col"))}, por ${u.por}. Quien ya tenga puntaje y venga en el archivo, queda con el nuevo.` : "Todavía no se han importado resultados."} />
    </>
  );
}
