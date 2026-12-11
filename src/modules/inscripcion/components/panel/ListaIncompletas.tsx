// Panel · Inscripciones incompletas (borradores desde Datos personales): indicadores, filtros, lista con
// selección para enviar recordatorios, copiar mensaje de WhatsApp y exportar a Excel.
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { CONFIG_PAISES } from "../../config/paises";
import { MAX_RECORDATORIOS, HORAS_SIN_ACTIVIDAD } from "../../borradores/contrato";
import { listarIncompletas, resumenIncompletas, type FiltrosIncompletas } from "../../borradores/service";
import type { AlcancePanel } from "../../panel/filtros";
import AccionesIncompletas from "./AccionesIncompletas";
import "./tablero.css";
import "./inscritos.css";

const formato = new Intl.NumberFormat("es", { useGrouping: "always" });

type Props = { alcance: AlcancePanel; filtros: FiltrosIncompletas; consulta: string; puedeEnviar: boolean; puedeExportar: boolean };

export default async function ListaIncompletas({ alcance, filtros, consulta, puedeEnviar, puedeExportar }: Props) {
  const [filas, r] = await Promise.all([listarIncompletas(alcance, filtros, 1000), resumenIncompletas(alcance)]);
  const sedes = alcance.paises.flatMap((p) => CONFIG_PAISES[p].sedes.filter((s) => !s.sede).map((s) => ({ id: s.id, nombre: `${s.nombre} (${NOMBRE_PAIS[p]})` })));
  const fecha = new Intl.DateTimeFormat("es", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Montevideo" });
  return (
    <>
      <div className="t-cab">
        <div>
          <h1>Inscripciones incompletas</h1>
          <p>Personas que llegaron a Datos personales y no terminaron. Pendientes de recordatorio: más de {HORAS_SIN_ACTIVIDAD} h sin actividad y menos de {MAX_RECORDATORIOS} recordatorios.</p>
        </div>
      </div>

      <div className="t-kpis">
        <div className="kpi oscuro"><b>Incompletas</b><strong>{formato.format(r.incompletas)}</strong><small>sin terminar</small></div>
        <div className="kpi"><b>Pendientes de recordatorio</b><strong>{formato.format(r.pendientes)}</strong><small>listas para recordar</small></div>
        <div className="kpi"><b>Con recordatorio</b><strong>{formato.format(r.conRecordatorio)}</strong><small>recibieron al menos uno</small></div>
        <div className="kpi"><b>Completaron tras un recordatorio</b><strong>{formato.format(r.recuperadas)}</strong><small>{r.conRecordatorio ? `${Math.round((r.recuperadas / r.conRecordatorio) * 100)} % de quienes lo recibieron` : "—"}</small></div>
      </div>

      <form className="caja t-filtros e-filtros" method="get" action="/admin/incompletas" aria-label="Filtros">
        <label className="campo f-corto">Vista
          <select name="vista" defaultValue={filtros.pendientes ? "pendientes" : "todas"}>
            <option value="todas">Todas las incompletas</option>
            <option value="pendientes">Pendientes de recordatorio</option>
          </select>
        </label>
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
        <label className="campo f-corto">Campaña<input name="campana" defaultValue={filtros.campana} /></label>
        <label className="campo f-fecha">Actividad desde<input type="date" name="desde" defaultValue={filtros.desde} /></label>
        <label className="campo f-fecha">Hasta<input type="date" name="hasta" defaultValue={filtros.hasta} /></label>
        <button className="btn btn-primario" type="submit" id="filtrar_incompletas">Filtrar</button>
        <a className="t-limpiar" href="/admin/incompletas">Limpiar</a>
        {puedeExportar ? <a className="btn btn-borde" id="exportar_incompletas" href={`/api/admin/incompletas/exportar${consulta ? `?${consulta}` : ""}`}>Exportar a Excel</a> : null}
      </form>

      <AccionesIncompletas
        puedeEnviar={puedeEnviar}
        filas={filas.map((f) => ({
          id: f.id, nombre: f.nombre, correo: f.correo, whatsapp: f.whatsapp ?? "", pais: NOMBRE_PAIS[f.pais], paso: f.ultimoPasoNombre,
          actividad: fecha.format(f.ultimaActividad), campana: f.campana ?? "—", recordatorios: f.recordatorios, noRecordar: f.noRecordar,
          pendiente: f.pendiente, puedeRecordar: !f.noRecordar && f.recordatorios < MAX_RECORDATORIOS, mensaje: f.mensajeWhatsapp,
        }))}
      />
    </>
  );
}
