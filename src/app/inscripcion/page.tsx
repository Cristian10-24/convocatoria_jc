// /inscripcion · paso 0: elegir país. Abre desde la landing principal. Estática y sin indexar.
import { configDePaginas } from "@/shared/convocatoria/almacen";
import { PaginaPaises, metadataInscripcion } from "@/modules/inscripcion/components/PaginaInscripcion";

export const metadata = metadataInscripcion(null);

// Se rehace cada 20 segundos: así se ve lo que se cambia en el panel («Países y fechas») sin volver a publicar.
export const revalidate = 20;

export default async function Page() {
  return <PaginaPaises config={await configDePaginas()} />;
}
