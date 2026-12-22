// Paso 3 de la fase 1: cada persona con su puntaje, su decisión y el motivo.
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { cuantas, formatoNumero, TAM_PAGINA_FASE1 } from "../fase1/config";
import type { Criterio } from "../fase1/criterios";
import { aQueryFase1, type FiltrosFase1 } from "../fase1/filtros";
import type { ListaResultado, VistaFase1 } from "../fase1/service";
import type { Alcance } from "../tipos";
import DetalleFase1 from "./DetalleFase1";

const n = (x: number) => formatoNumero.format(x);
type Props = { r: ListaResultado; filtros: FiltrosFase1; alcance: Alcance; vista: VistaFase1; criterios: Criterio[]; puede: boolean; ruta: string };

export default function ResultadoFase1({ r, filtros, alcance, vista, criterios, puede, ruta }: Props) {
  const pag = (pagina: number) => `${ruta}${aQueryFase1({ ...filtros, pagina })}`;
  return (
    <>
      <FiltrosUrl accion={ruta} fijos={{ paso: "3" }} cuenta={r.cuenta} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre, documento o número de inscripción" }}
        valores={{ q: filtros.q, pais: filtros.pais, ciudad: filtros.ciudad, decision: filtros.decision, motivo: filtros.motivo, mano: filtros.mano }}
        grupos={[
          { titulo: "Lugar", campos: [
            { nombre: "pais", etiqueta: "País", tipo: "lista", opciones: alcance.paises.length > 1 ? alcance.paises.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) : [] },
            { nombre: "ciudad", etiqueta: "Ciudad", tipo: "lista", depende: "pais", opciones: vista.lugares.map((l) => ({ id: l.id, nombre: l.nombre, grupo: l.pais })) },
          ] },
          { titulo: "Decisión", campos: [
            { nombre: "decision", etiqueta: "Decisión", tipo: "lista", opciones: [{ id: "si", nombre: "Pasa" }, { id: "no", nombre: "No pasa" }] },
            { nombre: "motivo", etiqueta: "Motivo por el que no pasa", tipo: "lista", opciones: [...criterios.filter((k) => k.activo && k.grupo === "debe").map((k) => ({ id: k.id, nombre: k.nombre })), { id: "corte", nombre: "No llega al puntaje mínimo" }] },
            { nombre: "mano", etiqueta: "Cambios a mano", tipo: "lista", opciones: [{ id: "si", nombre: "Solo decisiones cambiadas a mano" }] },
          ] },
        ]} />
      <section className="caja tb-caja" aria-label="Resultado de la fase 1">
        <div className="tb-cab" role="status"><b>{cuantas(r.cuenta)}</b><span className="se-suave">En total: {n(r.resumen.pasan)} en «Pasa» y {n(r.resumen.total - r.resumen.pasan)} en «No pasa»</span></div>
        {r.filas.length === 0 ? (
          <div className="estado"><Search /><h2 className="h-caja">Nadie coincide con tu búsqueda</h2><p className="t-vacio">Prueba con menos filtros o con otra palabra.</p><Link className="btn btn-borde" href={`${ruta}?paso=3`}>Limpiar todo</Link></div>
        ) : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de resultados">
            <table className="tbl tb">
              <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col" className="num">Puntaje</th><th scope="col">Decisión</th><th scope="col">Motivo</th><th scope="col"><span className="solo-lector">Ver detalle</span></th></tr></thead>
              <tbody>{r.filas.map((f) => (
                <tr key={f.id}>
                  <td className="tb-pri"><b>{f.nombre}</b><span className="sub-celda">{f.radicado}</span></td>
                  <td>{f.ciudad}<span className="sub-celda">{NOMBRE_PAIS[f.pais]}</span></td>
                  <td className="num"><span className="tb-et">Puntaje: </span>{n(f.puntos)}</td>
                  <td><span className="f1-chips"><span className={f.pasa ? "chip c-si" : "chip c-mal"}>{f.pasa ? "Pasa" : "No pasa"}</span>{f.aMano ? <span className="chip c-info">A mano</span> : null}</span></td>
                  <td className="f1-motivo">{f.motivo}</td>
                  <td className="tb-fin"><DetalleFase1 id={f.id} nombre={f.nombre} puede={puede} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {r.cuenta > 0 ? (
          <nav className="tb-pie" aria-label="Páginas">
            <span>{n((r.pagina - 1) * TAM_PAGINA_FASE1 + 1)} a {n(Math.min(r.cuenta, r.pagina * TAM_PAGINA_FASE1))} de {n(r.cuenta)}</span>
            <span className="tb-paginas"><span>Página {n(r.pagina)} de {n(r.paginas)}</span>
              {r.pagina > 1 ? <Link className="btn-ico" href={pag(r.pagina - 1)} aria-label="Página anterior" title="Página anterior"><ChevronLeft /></Link> : <span className="btn-ico" aria-hidden="true"><ChevronLeft /></span>}
              {r.pagina < r.paginas ? <Link className="btn-ico" href={pag(r.pagina + 1)} aria-label="Página siguiente" title="Página siguiente"><ChevronRight /></Link> : <span className="btn-ico" aria-hidden="true"><ChevronRight /></span>}</span>
          </nav>
        ) : null}
      </section>
    </>
  );
}
