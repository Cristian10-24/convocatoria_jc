// Landing de la convocatoria · Colombia. Todo el contenido está en src/modules/convocatoria/; aquí solo se elige el país.
import { sedesDeLanding } from "@/app/_datos/ciudades";
import { configDePaginas } from "@/shared/convocatoria/almacen";
import Landing, { metadataLanding } from "@/modules/convocatoria/components/Landing";

export const metadata = metadataLanding("col");

// Se rehace cada 20 segundos: así se ve lo que se cambia en el panel («Países y fechas» y «Ciudades») sin volver a publicar.
export const revalidate = 20;

export default async function Page() {
  const [config, sedes] = await Promise.all([configDePaginas(), sedesDeLanding("col")]);
  return <Landing pais="col" config={config} sedes={sedes} />;
}
