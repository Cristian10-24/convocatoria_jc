// Inicio: landing principal de la convocatoria 2027 (sin país). Estática.
import { configDePaginas } from "@/shared/convocatoria/almacen";
import Landing, { metadataLanding } from "@/modules/convocatoria/components/Landing";

export const metadata = metadataLanding(null);

// Se rehace cada 20 segundos: así se ve lo que se cambia en el panel («Países y fechas») sin volver a publicar.
export const revalidate = 20;

export default async function Inicio() {
  return <Landing pais={null} config={await configDePaginas()} />;
}
