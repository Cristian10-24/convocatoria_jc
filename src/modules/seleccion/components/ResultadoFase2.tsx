// Pestaña «Resultado»: cada persona con su decisión y el motivo, y la confirmación de la fase.
import { Calculator } from "lucide-react";
import Link from "next/link";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import MenuExportar from "@/shared/ui/panel/MenuExportar";
import { cuantas, formatoNumero } from "../fase1/config";
import type { Fase2 } from "../fase2/estado";
import { aQueryFase2, ESTADO_VALOR, type FiltrosFase2 } from "../fase2/filtros";
import { MOTIVOS, NOMBRE_MOTIVO, textoRegla } from "../fase2/regla";
import { listarResultado2, TAM_PAGINA_FASE2, type Fuentes } from "../fase2/service";
import { ConfirmarFase2 } from "./AccionesFase2";
import { Marco, RUTA_FASE2, type PropsVista } from "./MarcoFase2";
import Paginacion from "./Paginacion";
import PersonaFase2 from "./PersonaFase2";
import { grupoLugar, NadieCoincide } from "./SeguimientoFase2";

const n = (x: number) => formatoNumero.format(x);

export default async function ResultadoFase2(p: PropsVista & { fuentes: Fuentes; fase: Fase2; filtros: FiltrosFase2 }) {
  const { fuentes, fase, filtros, alcance, v, puede, permisos } = p;
  if (!fase.simulacion) return (
    <Marco {...p} activa="resultado"><section className="caja"><div className="estado"><Calculator /><h2 className="h-caja">Primero simula</h2><p className="t-vacio">El resultado aparece después de la primera simulación.</p>
      <Link className="btn btn-borde" href={`${RUTA_FASE2}?vista=simulacion`}>Ir a Simulación</Link></div></section></Marco>
  );
  const d = await listarResultado2(fuentes, alcance, fase, filtros), { regla } = fase.simulacion;
  const exportar = (formato: string) => `/api/admin/seleccion/fase-2/exportar${aQueryFase2({ ...filtros, vista: "resultado", pagina: 1 })}&formato=${formato}`;
  const bloqueo = v.confirmada ? null : !v.todosLosPaises ? "Para confirmar hay que tener los cuatro países a cargo." : v.momento !== "terminada" ? "Confirma cuando termine el plazo de la fase." : v.viejo ? "Simula otra vez antes de confirmar."
    : v.pendientes ? "Primero revisa las respuestas que faltan." : null;
  return (
    <Marco {...p} activa="resultado" acciones={<>
      {permisos.exporta && d.resumen.total ? <MenuExportar excel={exportar("xlsx")} csv={exportar("csv")} /> : null}
      {permisos.gestiona && !v.confirmada?.lista ? <ConfirmarFase2 revision={v.revision} resumen={d.resumen} version={v.versionSimulada ?? 0} regla={textoRegla(regla)} bloqueo={bloqueo} reintento={Boolean(v.confirmada)} /> : null}
    </>}>
      <FiltrosUrl accion={RUTA_FASE2} fijos={{ vista: "resultado" }} cuenta={d.cuenta} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre, documento o número de inscripción" }}
        valores={{ q: filtros.q, pais: filtros.pais, ciudad: filtros.ciudad, decision: filtros.decision, motivo: filtros.motivo, mano: filtros.mano }}
        grupos={[grupoLugar(p), { titulo: "Decisión", campos: [
          { nombre: "decision", etiqueta: "Decisión", tipo: "lista", opciones: [{ id: "si", nombre: "Pasa" }, { id: "no", nombre: "No pasa" }] },
          { nombre: "motivo", etiqueta: "Motivo por el que no pasa", tipo: "lista", opciones: MOTIVOS.map((m) => ({ id: m, nombre: NOMBRE_MOTIVO[m].nombre })) },
          { nombre: "mano", etiqueta: "Cambios a mano", tipo: "lista", opciones: [{ id: "si", nombre: "Solo decisiones cambiadas a mano" }] },
        ] }]} />
      <section className="caja tb-caja" aria-label="Resultado de la fase 2">
        <div className="tb-cab" role="status"><b>{cuantas(d.cuenta)}</b><span className="se-suave">En total: {n(d.resumen.pasan)} en «Pasa» y {n(d.resumen.total - d.resumen.pasan)} en «No pasa»</span></div>
        {!d.filas.length ? <NadieCoincide vista="resultado" /> : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de resultados"><table className="tbl tb">
            <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col" className="num">Puntaje de la prueba</th><th scope="col">Preguntas</th><th scope="col">Decisión</th><th scope="col">Motivo</th><th scope="col"><span className="solo-lector">Abrir</span></th></tr></thead>
            <tbody>{d.filas.map((f) => (
              <tr key={f.id}>
                <td className="tb-pri"><b>{f.nombre}</b><span className="sub-celda">{f.radicado}</span></td>
                <td>{f.ciudad}<span className="sub-celda">{NOMBRE_PAIS[f.pais]}</span></td>
                <td className="num"><span className="tb-et">Puntaje: </span>{f.puntos === null ? <span className="se-suave">Sin puntaje</span> : n(f.puntos)}</td>
                <td><span className="tb-et">Preguntas: </span>{f.valor ? <span className={ESTADO_VALOR[f.valor].clase}>{ESTADO_VALOR[f.valor].nombre}</span> : "Respondidas"}</td>
                <td><span className="f1-chips"><span className={f.pasa ? "chip c-si" : "chip c-mal"}>{f.pasa ? "Pasa" : "No pasa"}</span>{f.aMano ? <span className="chip c-info">A mano</span> : null}</span></td>
                <td className="f1-motivo">{f.motivo}</td>
                <td className="tb-fin"><PersonaFase2 id={f.id} nombre={f.nombre} puede={puede} decide /></td>
              </tr>
            ))}</tbody></table></div>
        )}
        <Paginacion {...d} tam={TAM_PAGINA_FASE2} ir={(pagina) => `${RUTA_FASE2}${aQueryFase2({ ...filtros, vista: "resultado", pagina })}`} />
      </section>
    </Marco>
  );
}
