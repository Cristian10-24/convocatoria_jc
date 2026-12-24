// Panel · Embudo del formulario (seguimiento propio, anónimo): indicadores, pasos con abandono y campos con más
// errores. Se dibuja en el servidor; los filtros quedan en la URL.
import { Info } from "lucide-react";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import RefrescoAutomatico from "@/shared/ui/RefrescoAutomatico";
import { embudo, type FiltrosEmbudo } from "../../panel/embudo";
import type { AlcancePanel } from "../../panel/filtros";
import { leerFormularios } from "../../formulario/leer";
import { campoPais, campoSede, camposFecha } from "./camposFiltro";
import { Caja } from "./Graficas";
import "./tablero.css";

const formato = new Intl.NumberFormat("es", { useGrouping: "always" });
const porc = (n: number) => `${new Intl.NumberFormat("es", { maximumFractionDigits: 1 }).format(n)} %`;

export default async function EmbudoPanel({ alcance, filtros }: { alcance: AlcancePanel; filtros: FiltrosEmbudo }) {
  const [e, formularios] = await Promise.all([embudo(alcance, filtros), leerFormularios()]);
  // La campaña elegida se ofrece siempre, aunque los demás filtros la dejen sin sesiones: así se puede quitar.
  const campanas = [...new Set([...(filtros.campana ? [filtros.campana] : []), ...e.campanas])];
  const tope = Math.max(1, ...e.pasos.map((p) => p.llegaron));

  return (
    <>
      <RefrescoAutomatico />
      <div className="t-cab">
        <div>
          <h1>Embudo del formulario</h1>
          <p>Seguimiento propio y anónimo: cuenta a todas las personas, acepten o no las cookies. Se actualiza solo cada 30 segundos.</p>
        </div>
      </div>

      <FiltrosUrl accion="/admin/embudo"
        valores={{ pais: filtros.pais, sede: filtros.sede, campana: filtros.campana, desde: filtros.desde, hasta: filtros.hasta }}
        grupos={[
          { titulo: "Lugar", campos: [campoPais(alcance), campoSede(alcance, formularios)] },
          { titulo: "Origen", campos: [{ nombre: "campana", etiqueta: "Campaña (utm_campaign)", tipo: "lista", opciones: campanas.map((c) => ({ id: c, nombre: c })) }] },
          { titulo: "Fecha", campos: camposFecha() },
        ]} />

      <div className="t-kpis">
        <div className="kpi oscuro"><b>Abrieron el formulario</b><strong>{formato.format(e.abrieron)}</strong><small>sesiones</small></div>
        <div className="kpi"><b>Iniciadas</b><strong>{formato.format(e.iniciadas)}</strong><small>completaron el primer paso</small></div>
        <div className="kpi"><b>Incompletas</b><strong>{formato.format(e.incompletas)}</strong><small>iniciadas sin terminar</small></div>
        <div className="kpi"><b>Finalizadas</b><strong>{formato.format(e.finalizadas)}</strong><small>inscripción guardada</small></div>
        <div className="kpi"><b>Conversión</b><strong>{porc(e.conversion)}</strong><small>finalizadas / abrieron</small></div>
      </div>

      {e.abrieron === 0 ? (
        <div className="caja estado vacio"><Info /><p className="t-vacio">Todavía no hay sesiones con estos filtros.</p></div>
      ) : (
        <>
          <Caja titulo="Pasos" nota="llegaron · completaron · abandono" ancha>
            <div className="tbl-marco" role="region" aria-label="Embudo por paso" tabIndex={0}>
              <table className="tbl e-tabla">
                <thead><tr><th scope="col">Paso</th><th scope="col">Llegaron</th><th scope="col">Completaron</th><th scope="col">Abandono</th><th scope="col" aria-hidden="true"></th></tr></thead>
                <tbody>
                  {e.pasos.map((p, i) => (
                    <tr key={p.id}>
                      <th scope="row">{i + 1}. {p.nombre}</th>
                      <td className="i-num">{formato.format(p.llegaron)}</td>
                      <td className="i-num">{formato.format(p.completaron)}</td>
                      <td className={p.abandono >= 20 ? "i-num e-alto" : "i-num"}>{porc(p.abandono)}</td>
                      <td aria-hidden="true" className="e-barra"><span className="b-pista"><span style={{ width: `${Math.max(1, Math.round((p.llegaron / tope) * 100))}%` }} /></span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Caja>
          <Caja titulo="Campos con más errores de validación" nota="sin valores: solo el nombre del campo" ancha>
            {e.errores.length === 0 ? <p className="t-vacio">Sin errores registrados.</p> : (
              <div className="tbl-marco" role="region" aria-label="Errores por campo" tabIndex={0}>
                <table className="tbl">
                  <thead><tr><th scope="col">Paso</th><th scope="col">Campo</th><th scope="col">Veces</th></tr></thead>
                  <tbody>{e.errores.map((x) => <tr key={`${x.paso}.${x.campo}`}><td>{x.pasoNombre}</td><td>{x.campoNombre}</td><td className="i-num">{formato.format(x.veces)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </Caja>
        </>
      )}
    </>
  );
}
