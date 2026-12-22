// Landing de la convocatoria · Uruguay. Todo el contenido está en src/modules/convocatoria/; aquí solo se elige cuál.
// LANDING_URUGUAY_2027 (content/contenido.ts) elige entre el diseño 2027 y la landing anterior, que sigue intacta.
import { configDePaginas } from "@/shared/convocatoria/almacen";
import Landing, { metadataLanding } from "@/modules/convocatoria/components/Landing";
import { LANDING_URUGUAY_2027 } from "@/modules/convocatoria/content/contenido";
import LandingUy2027 from "@/modules/convocatoria/uy2027/LandingUy2027";

export const metadata = metadataLanding("uy");

// Se rehace cada 20 segundos: así se ve lo que se cambia en el panel («Países y fechas») sin volver a publicar.
export const revalidate = 20;

export default async function Page() {
  const config = await configDePaginas();
  return LANDING_URUGUAY_2027 ? <LandingUy2027 config={config} /> : <Landing pais="uy" config={config} />;
}
