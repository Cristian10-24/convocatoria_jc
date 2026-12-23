// Fase 2 (diseño aprobado, dic. 2026). Accesos, Seguimiento y Preguntas llevan cada uno su ida y vuelta de archivos;
// Simulación y Resultado deciden quién pasa a entrevista.
import type { FiltrosAccesos } from "../accesos/filtros";
import type { FiltrosFase2, Vista } from "../fase2/filtros";
import { verFase2Panel, type Fuentes } from "../fase2/service";
import type { Alcance } from "../tipos";
import ListaAccesos from "./ListaAccesos";
import type { Permisos2 } from "./MarcoFase2";
import PreguntasFase2 from "./PreguntasFase2";
import ResultadoFase2 from "./ResultadoFase2";
import SeguimientoFase2 from "./SeguimientoFase2";
import SimulacionFase2 from "./SimulacionFase2";
import "./seleccion.css";
import "./fase1.css";
import "./fase2.css";

type Props = { fuentes: Fuentes; alcance: Alcance; filtros: FiltrosFase2; accesos: FiltrosAccesos; permisos: Permisos2 };

export default async function Fase2({ fuentes, alcance, filtros, accesos, permisos }: Props) {
  const { vista: v, fase } = await verFase2Panel(fuentes, alcance);
  // Antes de que empiece la fase solo se preparan los accesos.
  const empezo = v.momento !== "antes";
  const activa: Vista = !empezo ? "accesos" : (filtros.vista ?? (v.confirmada ? "resultado" : "seguimiento"));
  const comun = { v, alcance, permisos, puede: permisos.gestiona && !v.confirmada };
  return activa === "accesos" ? <ListaAccesos {...comun} personas={fuentes.personas} filtros={accesos} />
    : activa === "seguimiento" ? <SeguimientoFase2 {...comun} fuentes={fuentes} filtros={filtros} />
    : activa === "preguntas" ? <PreguntasFase2 {...comun} fuentes={fuentes} filtros={filtros} />
    : activa === "simulacion" ? <SimulacionFase2 {...comun} fase={fase} />
    : <ResultadoFase2 {...comun} fuentes={fuentes} fase={fase} filtros={filtros} />;
}
