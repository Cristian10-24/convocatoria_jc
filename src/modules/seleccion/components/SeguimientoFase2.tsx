// Pestaña «Seguimiento»: quién hizo la prueba, quién respondió y los resultados que se importan.
import { CircleCheck, CircleDashed, Clock, MailWarning, Search } from "lucide-react";
import Link from "next/link";
import { aLocal, diaDe, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { cuantas, formatoNumero } from "../fase1/config";
import { aQueryFase2, AVANCES, ESTADO_AVANCE, type FiltrosFase2 } from "../fase2/filtros";
import { listarSeguimiento, TAM_PAGINA_FASE2, type Fuentes } from "../fase2/service";
import AccionesArchivo from "./AccionesArchivo";
import { Marco, NadieEnLaFase, Proceso, RUTA_FASE2, type PropsVista } from "./MarcoFase2";
import Paginacion from "./Paginacion";
import PersonaFase2 from "./PersonaFase2";

const n = (x: number) => formatoNumero.format(x);
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export function Marca({ si, sinTexto, siTexto }: { si: boolean; siTexto: string; sinTexto: string }) {
  return <span className={si ? "f2-marca si" : "f2-marca"}>{si ? <CircleCheck /> : <CircleDashed />}{si ? siTexto : sinTexto}</span>;
}
/** País y ciudad: los mismos en todas las pestañas. */
export const grupoLugar = ({ alcance, v }: Pick<PropsVista, "alcance" | "v">) => ({ titulo: "Lugar", campos: [
  { nombre: "pais", etiqueta: "País", tipo: "lista" as const, opciones: alcance.paises.length > 1 ? alcance.paises.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) : [] },
  { nombre: "ciudad", etiqueta: "Ciudad", tipo: "lista" as const, depende: "pais", opciones: v.lugares.map((l) => ({ id: l.id, nombre: l.nombre, grupo: l.pais })) },
] });
export function NadieCoincide({ vista }: { vista: string }) {
  return <div className="estado"><Search /><h2 className="h-caja">Nadie coincide con tu búsqueda</h2><p className="t-vacio">Prueba con menos filtros o con otra palabra.</p><Link className="btn btn-borde" href={`${RUTA_FASE2}?vista=${vista}`}>Limpiar todo</Link></div>;
}

export default async function SeguimientoFase2(p: PropsVista & { fuentes: Fuentes; filtros: FiltrosFase2 }) {
  const { fuentes, filtros, alcance, permisos, v, puede } = p, d = await listarSeguimiento(fuentes, alcance, filtros);
  const ver = (c: Partial<FiltrosFase2>) => `${RUTA_FASE2}${aQueryFase2({ ...filtros, vista: "seguimiento", pagina: 1, ...c })}`;
  const cerro = v.momento === "terminada", archivos = permisos.archivos && !v.confirmada;
  return (
    <Marco {...p} activa="seguimiento" acciones={archivos && d.enFase ? <AccionesArchivo tipo="resultados" ultima={d.ultima} principal /> : null}>
      {!d.enFase ? <NadieEnLaFase /> : <>
        {permisos.archivos ? <Proceso numero={2} titulo="Resultados de la prueba" pasos={[
          { nombre: "Las personas hacen la prueba", detalle: `${cerro ? "Cerró el" : "Hasta el"} ${diaDe(`${v.dias.fin}T00:00`)}`, hecho: cerro },
          { nombre: "Descargar los resultados", detalle: "En la plataforma de la prueba", hecho: Boolean(d.ultima) },
          { nombre: "Importar los resultados", detalle: d.ultima ? `Última vez: ${cuando(d.ultima.en)}` : "Pendiente", hecho: Boolean(d.ultima) },
        ]} /> : null}
        <section className="caja se-cifras" aria-label="Avance">
          {AVANCES.map((k) => {
            const c = d.cifras[k] ?? 0, on = filtros.avance === k;
            return <Link key={k} className={on ? "se-cifra is-on" : "se-cifra"} aria-current={on ? "true" : undefined} scroll={false} href={ver({ avance: on ? undefined : k })}><span>{ESTADO_AVANCE[k].varios}</span><b>{n(c)}</b><span className="sub-celda">{pct(c, d.enFase)} %</span></Link>;
          })}
          <div className="se-cifra"><span className="f2-marca"><Clock />{cerro ? "Plazo terminado" : "Tiempo"}</span><b className="se-menor">{cerro ? "Cerrada" : v.quedan}</b><span className="sub-celda">{cerro ? "Cerró" : "Cierra"} el {cuando(v.cierraEn - 1)}</span></div>
        </section>
        <p className="se-suave f1-linea">{d.ultima ? `Última importación de resultados: ${cuando(d.ultima.en)}, por ${d.ultima.por}.` : "Todavía no se han importado resultados de la prueba."}</p>
        {d.correosFallidos ? (
          <div className="d-alerta" role="note"><MailWarning /><div className="f2-aviso"><div><b>{d.correosFallidos === 1 ? "1 correo no se entregó" : `${n(d.correosFallidos)} correos no se entregaron`}</b><p className="se-p">Esas personas no tienen su usuario ni su contraseña. {permisos.archivos ? "Corrige la dirección en Accesos y envíalo otra vez." : "Administración puede corregir la dirección y enviarlo otra vez."}</p></div>
            <Link className="btn btn-borde" href={permisos.archivos ? `${RUTA_FASE2}?vista=accesos&envio=fallido` : ver({ correo: "fallido", avance: undefined })}>Ver personas</Link></div></div>
        ) : null}
        <FiltrosUrl accion={RUTA_FASE2} fijos={{ vista: "seguimiento" }} cuenta={d.cuenta} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre o número de inscripción" }}
          valores={{ q: filtros.q, pais: filtros.pais, ciudad: filtros.ciudad, avance: filtros.avance, correo: filtros.correo }}
          grupos={[grupoLugar(p), { titulo: "Avance", campos: [
            { nombre: "avance", etiqueta: "Estado", tipo: "lista", opciones: AVANCES.map((k) => ({ id: k, nombre: ESTADO_AVANCE[k].nombre })) },
            { nombre: "correo", etiqueta: "Correo", tipo: "lista", opciones: [{ id: "fallido", nombre: "No entregado" }, { id: "compartido", nombre: "Compartido con otra persona" }] },
          ] }]} />
        <section className="caja tb-caja" aria-label="Personas en la fase 2">
          <div className="tb-cab" role="status"><b>{cuantas(d.cuenta)}</b><span className="se-suave">{n(d.enFase)} en la fase 2, sin contar repetidas</span></div>
          {!d.filas.length ? <NadieCoincide vista="seguimiento" /> : (
            <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de seguimiento"><table className="tbl tb">
              <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col">Prueba</th><th scope="col">Preguntas</th><th scope="col" className="num">Puntaje de la prueba</th><th scope="col">Estado</th><th scope="col"><span className="solo-lector">Abrir</span></th></tr></thead>
              <tbody>{d.filas.map((f) => (
                <tr key={f.id}>
                  <td className="tb-pri"><b>{f.nombre}</b><span className="sub-celda">{f.radicado}</span></td>
                  <td>{f.ciudad}<span className="sub-celda">{NOMBRE_PAIS[f.pais]}</span></td>
                  <td><span className="tb-et">Prueba: </span><Marca si={f.puntos !== null} siTexto="Realizada" sinTexto="Sin resultado" /></td>
                  <td><span className="tb-et">Preguntas: </span><Marca si={f.respondio} siTexto="Respondidas" sinTexto="Sin responder" /></td>
                  <td className="num"><span className="tb-et">Puntaje: </span>{f.puntos === null ? <span className="se-suave">Sin puntaje</span> : n(f.puntos)}</td>
                  <td><span className={ESTADO_AVANCE[f.estado].clase}>{ESTADO_AVANCE[f.estado].nombre}</span>{f.correoFallido ? <span className="sub-celda">El correo no le llegó</span> : null}</td>
                  <td className="tb-fin"><PersonaFase2 id={f.id} nombre={f.nombre} puede={puede} /></td>
                </tr>
              ))}</tbody></table></div>
          )}
          <Paginacion {...d} tam={TAM_PAGINA_FASE2} ir={(pagina) => ver({ pagina })} />
        </section>
      </>}
    </Marco>
  );
}
