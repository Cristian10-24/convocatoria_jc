// Fase 1 (diseño aprobado, dic. 2026): criterios, simulación y resultado en tres pasos. Simular no cambia a nadie de fase;
// confirmar bloquea la fase y pasa a las personas a la fase 2.
import { CircleCheck, Info, Lock, Monitor, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { aLocal, diaDe, fechaHora, listaPaises } from "@/shared/config/calendario";
import MenuExportar from "@/shared/ui/panel/MenuExportar";
import { PASOS_FASE1 } from "../fase1/config";
import { textoQuienesPasan } from "../fase1/criterios";
import { aQueryFase1, type FiltrosFase1 } from "../fase1/filtros";
import { contarDecisiones, listarResultado, reservados, resumir, verFase1, type AlcanceSensible, type Fuentes, type VistaFase1 } from "../fase1/service";
import { ConfirmarFase1, Simular } from "./AccionesFase1";
import CriteriosFase1 from "./CriteriosFase1";
import ResultadoFase1 from "./ResultadoFase1";
import SimulacionFase1, { SinSimulacion } from "./SimulacionFase1";
import "./seleccion.css";
import "./fase1.css";

const RUTA = "/admin/seleccion/fase-1";
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));

type Props = { fuentes: Fuentes; alcance: AlcanceSensible; filtros: FiltrosFase1; gestiona: boolean; exporta: boolean };

export default async function Fase1({ fuentes, alcance, filtros, gestiona, exporta }: Props) {
  const { vista, fase } = await verFase1(fuentes, alcance);
  const { paso } = filtros, simulada = Boolean(fase.simulacion), bloqueada = Boolean(vista.confirmada);
  const puede = gestiona && !bloqueada;
  const resultado = paso === 3 && simulada ? await listarResultado(fuentes, alcance, fase, filtros) : null;
  const resumen = paso === 2 && simulada ? resumir(fase, vista.lugares, await contarDecisiones(fase, alcance)) : null;
  const ocultos = reservados(fase.simulacion, alcance), visibles = (fase.simulacion?.ajustes.criterios ?? []).filter((k) => !ocultos.has(k.id));
  const sinActivos = !vista.ajustes.criterios.some((k) => k.activo);
  const exportar = (formato: string) => { const q = aQueryFase1({ ...filtros, paso: 1, pagina: 1 }); return `/api/admin/seleccion/fase-1/exportar${q ? `${q}&` : "?"}formato=${formato}`; };
  return (
    <>
      <div className="t-cab">
        <div><h1>Fase 1</h1><p>Filtro y puntaje. Empieza el {diaDe(vista.inicio)}.</p></div>
        <div className="se-acciones">
          {paso === 3 && exporta && resultado?.resumen.total ? <MenuExportar excel={exportar("xlsx")} csv={exportar("csv")} /> : null}
          {puede && paso === 1 ? <Simular revision={vista.revision} bloqueado={sinActivos} principal /> : null}
          {puede && paso === 2 && simulada ? <Simular revision={vista.revision} bloqueado={sinActivos} otra principal={Boolean(vista.viejo)} /> : null}
          {paso === 2 && simulada && !vista.viejo ? <Link className="btn btn-primario" href={`${RUTA}?paso=3`}>Ver resultado</Link> : null}
          {puede && paso === 3 && vista.viejo ? <Simular revision={vista.revision} bloqueado={sinActivos} otra principal /> : null}
          {gestiona && paso === 3 && resultado && !vista.confirmada?.lista && !vista.viejo ? (
            <ConfirmarFase1 revision={vista.revision} resumen={resultado.resumen} version={vista.versionSimulada ?? 0} regla={textoQuienesPasan(fase.simulacion!.ajustes)}
              bloqueo={!vista.todosLosPaises ? "Para confirmar hay que tener los cuatro países a cargo." : vista.abiertos.length ? "Confirma cuando cierren las inscripciones de todos los países." : null} reintento={bloqueada} />
          ) : null}
        </div>
      </div>

      <Avisos vista={vista} gestiona={gestiona} />

      <nav aria-label="Pasos de la fase 1">
        <ol className="se-pasos f1-pasos">
          {PASOS_FASE1.map((t, i) => (
            <li key={t} className={paso === i + 1 ? "is-on" : undefined}>
              <span aria-hidden="true">{i + 1}</span><Link href={i ? `${RUTA}?paso=${i + 1}` : RUTA} aria-current={paso === i + 1 ? "step" : undefined}>{t}</Link>
            </li>
          ))}
        </ol>
      </nav>

      {paso === 1 ? <CriteriosFase1 key={vista.revision} vista={vista} puede={puede} />
        : !simulada ? <SinSimulacion puede={puede && !sinActivos} revision={vista.revision} />
        : resumen ? <SimulacionFase1 r={resumen} ruta={RUTA} />
        : resultado ? <ResultadoFase1 r={resultado} filtros={filtros} alcance={alcance} vista={vista} criterios={visibles} puede={puede} ruta={RUTA} /> : null}
    </>
  );
}

function Avisos({ vista: v, gestiona }: { vista: VistaFase1; gestiona: boolean }) {
  const enProrroga = v.abiertos.length > 0 && v.abiertos.every((x) => x.prorrogaHasta);
  const fin = Math.max(0, ...v.abiertos.map((x) => x.prorrogaHasta ?? 0));
  return (
    <>
      {v.confirmada?.lista ? (
        <div className="aviso-panel ok"><CircleCheck /><div className="aviso-panel-texto"><span><b>Fase 1 confirmada el {cuando(v.confirmada.en)}, por {v.confirmada.por}.</b> Los criterios y las decisiones quedaron bloqueados. Los accesos y el resultado se envían desde Correos.</span>
          <Link className="btn btn-texto" href="/admin/seleccion/fase-2">Ir a la fase 2</Link></div></div>
      ) : v.confirmada ? (
        <div className="aviso-err" role="alert"><TriangleAlert /><span><b>La confirmación quedó a medias.</b> Los criterios ya están bloqueados, pero falta pasar personas a la fase 2. Entra a Resultado y toca «Terminar de confirmar».</span></div>
      ) : null}
      {v.viejo ? (
        <div className="d-alerta" role="note"><TriangleAlert /><div><b>{v.viejo === "criterios" ? "Cambiaron los criterios después de simular" : v.viejo === "fecha" ? "Cambió la fecha en que empieza la fase, y la edad se cuenta a ese día" : "Hay inscripciones nuevas o cambios en las repetidas desde la última simulación"}</b>
          <p className="se-p">Lo que ves salió de la versión {v.versionSimulada}{v.viejo === "criterios" ? ` y ahora va la ${v.version}` : ""}. Simula otra vez para actualizarlo.</p></div></div>
      ) : null}
      {v.abiertos.length ? (
        <div className="aviso-info"><Lock /><span><b>{enProrroga ? "La prórroga todavía no termina." : "Las inscripciones todavía no terminan."}</b> {enProrroga ? `Termina el ${cuando(fin)} (hora de Colombia).` : `Falta que cierre ${listaPaises(v.abiertos.map((x) => x.pais))}.`} {gestiona ? "Puedes preparar los criterios y simular. Cuando termine, simula otra vez para incluir a todas las personas y confirma." : "La fase se confirma cuando cierren."}</span></div>
      ) : null}
      {gestiona && !v.todosLosPaises && !v.confirmada ? <div className="aviso-info"><Info /><span>Los criterios valen para los cuatro países y aquí ves las cifras de los tuyos. La fase la confirma quien tiene los cuatro a cargo.</span></div> : null}
      {!gestiona ? <div className="aviso-info"><Info /><span>Tu rol puede consultar esta fase, sin cambiarla.</span></div>
        : !v.confirmada ? <div className="aviso-info f1-solo-celular"><Monitor /><span>Desde el celular puedes consultar. Para editar, simular o confirmar, abre el panel en un computador.</span></div> : null}
    </>
  );
}
