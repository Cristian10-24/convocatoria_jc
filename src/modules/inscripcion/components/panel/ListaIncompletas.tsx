// Panel · Inscripciones incompletas (borradores desde Datos personales): indicadores, filtros, lista con
// selección para enviar recordatorios, copiar mensaje de WhatsApp y exportar a Excel.
import { Download } from "lucide-react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { MAX_RECORDATORIOS, HORAS_SIN_ACTIVIDAD } from "../../borradores/contrato";
import { listarIncompletas, resumenIncompletas, type FiltrosIncompletas } from "../../borradores/service";
import type { AlcancePanel } from "../../panel/filtros";
import AccionesIncompletas from "./AccionesIncompletas";
import { leerFormularios } from "../../formulario/leer";
import { campoPais, campoSede, camposFecha } from "./camposFiltro";
import "./tablero.css";
import "./inscritos.css";

const formato = new Intl.NumberFormat("es", { useGrouping: "always" });

type Props = { alcance: AlcancePanel; filtros: FiltrosIncompletas; consulta: string; puedeEnviar: boolean; puedeExportar: boolean };

export default async function ListaIncompletas({ alcance, filtros, consulta, puedeEnviar, puedeExportar }: Props) {
  const [filas, r, formularios] = await Promise.all([listarIncompletas(alcance, filtros, 1000), resumenIncompletas(alcance), leerFormularios()]);
  const fecha = new Intl.DateTimeFormat("es", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Montevideo" });
  return (
    <>
      <div className="t-cab">
        <div>
          <h1>Inscripciones incompletas</h1>
          <p>Personas que llegaron a Datos personales y no terminaron. Pendientes de recordatorio: más de {HORAS_SIN_ACTIVIDAD} h sin actividad y menos de {MAX_RECORDATORIOS} recordatorios.</p>
        </div>
        {puedeExportar ? <a className="btn btn-borde" id="exportar_incompletas" href={`/api/admin/incompletas/exportar${consulta ? `?${consulta}` : ""}`}><Download />Exportar a Excel</a> : null}
      </div>

      <div className="t-kpis">
        <div className="kpi oscuro"><b>Incompletas</b><strong>{formato.format(r.incompletas)}</strong><small>sin terminar</small></div>
        <div className="kpi"><b>Pendientes de recordatorio</b><strong>{formato.format(r.pendientes)}</strong><small>listas para recordar</small></div>
        <div className="kpi"><b>Con recordatorio</b><strong>{formato.format(r.conRecordatorio)}</strong><small>recibieron al menos uno</small></div>
        <div className="kpi"><b>Completaron tras un recordatorio</b><strong>{formato.format(r.recuperadas)}</strong><small>{r.conRecordatorio ? `${Math.round((r.recuperadas / r.conRecordatorio) * 100)} % de quienes lo recibieron` : "—"}</small></div>
      </div>

      <FiltrosUrl accion="/admin/incompletas" cuenta={filas.length} unidad={["persona", "personas"]}
        valores={{ vista: filtros.pendientes ? "pendientes" : undefined, pais: filtros.pais, sede: filtros.sede, campana: filtros.campana, desde: filtros.desde, hasta: filtros.hasta }}
        grupos={[
          { titulo: "Recordatorios", campos: [{ nombre: "vista", etiqueta: "Estado", tipo: "lista", opciones: [{ id: "pendientes", nombre: "Pendientes de recordatorio" }] }] },
          { titulo: "Lugar", campos: [campoPais(alcance), campoSede(alcance, formularios)] },
          { titulo: "Origen", campos: [{ nombre: "campana", etiqueta: "Campaña", tipo: "texto" }] },
          { titulo: "Última actividad", campos: camposFecha() },
        ]} />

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
