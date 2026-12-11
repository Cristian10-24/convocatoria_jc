// Panel · Embudo del formulario (seguimiento propio, anónimo): indicadores, pasos con abandono y campos con más
// errores. Se dibuja en el servidor; los filtros son un formulario GET (funciona sin JavaScript).
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Icono from "@/shared/ui/Icono";
import RefrescoAutomatico from "@/shared/ui/RefrescoAutomatico";
import { CONFIG_PAISES } from "../../config/paises";
import { embudo, type FiltrosEmbudo } from "../../panel/embudo";
import type { AlcancePanel } from "../../panel/filtros";
import { Caja } from "./Graficas";
import "./tablero.css";

const formato = new Intl.NumberFormat("es", { useGrouping: "always" });
const porc = (n: number) => `${new Intl.NumberFormat("es", { maximumFractionDigits: 1 }).format(n)} %`;

export default async function EmbudoPanel({ alcance, filtros }: { alcance: AlcancePanel; filtros: FiltrosEmbudo }) {
  const e = await embudo(alcance, filtros);
  const sedes = alcance.paises.flatMap((p) => CONFIG_PAISES[p].sedes.filter((s) => !s.sede).map((s) => ({ id: s.id, nombre: `${s.nombre} (${NOMBRE_PAIS[p]})` })));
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

      <form className="caja t-filtros e-filtros" method="get" action="/admin/embudo" aria-label="Filtros del embudo">
        <label className="campo f-corto">País
          <select name="pais" defaultValue={filtros.pais ?? ""}>
            <option value="">Todos</option>
            {alcance.paises.map((p) => <option key={p} value={p}>{NOMBRE_PAIS[p]}</option>)}
          </select>
        </label>
        <label className="campo f-corto">Sede
          <select name="sede" defaultValue={filtros.sede ?? ""}>
            <option value="">Todas</option>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
        <label className="campo f-corto">Campaña (utm_campaign)
          <select name="campana" defaultValue={filtros.campana ?? ""}>
            <option value="">Todas</option>
            {e.campanas.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="campo f-fecha">Desde<input type="date" name="desde" defaultValue={filtros.desde} /></label>
        <label className="campo f-fecha">Hasta<input type="date" name="hasta" defaultValue={filtros.hasta} /></label>
        <button className="btn btn-primario" type="submit" id="filtrar_embudo">Filtrar</button>
        <a className="t-limpiar" href="/admin/embudo">Limpiar</a>
      </form>

      <div className="t-kpis">
        <div className="kpi oscuro"><b>Abrieron el formulario</b><strong>{formato.format(e.abrieron)}</strong><small>sesiones</small></div>
        <div className="kpi"><b>Iniciadas</b><strong>{formato.format(e.iniciadas)}</strong><small>completaron el primer paso</small></div>
        <div className="kpi"><b>Incompletas</b><strong>{formato.format(e.incompletas)}</strong><small>iniciadas sin terminar</small></div>
        <div className="kpi"><b>Finalizadas</b><strong>{formato.format(e.finalizadas)}</strong><small>inscripción guardada</small></div>
        <div className="kpi"><b>Conversión</b><strong>{porc(e.conversion)}</strong><small>finalizadas / abrieron</small></div>
      </div>

      {e.abrieron === 0 ? (
        <div className="caja estado vacio"><Icono nombre="info" /><p className="t-vacio">Todavía no hay sesiones con estos filtros.</p></div>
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
