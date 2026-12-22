// Landing de la convocatoria · Colombia. Todo el contenido está en src/modules/convocatoria/; aquí solo se elige el país.
import { configDePaginas } from "@/shared/convocatoria/almacen";
import Landing, { metadataLanding } from "@/modules/convocatoria/components/Landing";

export const metadata = metadataLanding("col");

// Se rehace cada 20 segundos: así se ve lo que se cambia en el panel («Países y fechas») sin volver a publicar.
export const revalidate = 20;

export default async function Page() {
  return <Landing pais="col" config={await configDePaginas()} />;
}
