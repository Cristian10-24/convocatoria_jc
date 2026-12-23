// Pestaña «Preguntas»: si lo que respondió cada persona cumple, revisado a mano o con un archivo analizado por fuera.
import { ListChecks } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { cuantas, formatoNumero } from "../fase1/config";
import { aQueryFase2, ESTADO_VALOR, VALORES, type FiltrosFase2 } from "../fase2/filtros";
import { listarPreguntas, TAM_PAGINA_FASE2, type Fuentes } from "../fase2/service";
import AccionesArchivo from "./AccionesArchivo";
import DescargarRespuestas from "./DescargarRespuestas";
import { Marco, NadieEnLaFase, Proceso, RUTA_FASE2, type PropsVista } from "./MarcoFase2";
import Paginacion from "./Paginacion";
import PersonaFase2 from "./PersonaFase2";
import { grupoLugar, Marca, NadieCoincide, pct } from "./SeguimientoFase2";

const n = (x: number) => formatoNumero.format(x);
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));

export default async function PreguntasFase2(p: PropsVista & { fuentes: Fuentes; filtros: FiltrosFase2 }) {
  const { fuentes, filtros, alcance, permisos, v, puede } = p, d = await listarPreguntas(fuentes, alcance, filtros);
  const ver = (c: Partial<FiltrosFase2>) => `${RUTA_FASE2}${aQueryFase2({ ...filtros, vista: "preguntas", pagina: 1, ...c })}`;
  const por = d.cifras.por ?? 0, respondieron = d.enFase - (d.cifras.sin ?? 0), archivos = permisos.archivos && !v.confirmada;
  return (
    <Marco {...p} activa="preguntas" acciones={d.enFase ? <>
      {puede && d.primera ? <PersonaFase2 id={d.primera} nombre="" puede boton={{ texto: `Revisar una por una (${n(por)})`, principal: !archivos }} /> : null}
      {archivos ? <><DescargarRespuestas porRevisar={por} todas={respondieron} principal={!d.descarga} /><AccionesArchivo tipo="valoraciones" ultima={d.ultima} principal={Boolean(d.descarga)} /></> : null}
    </> : null}>
      {!d.enFase ? <NadieEnLaFase /> : <>
        {permisos.archivos ? <Proceso numero={3} titulo="Respuestas a las preguntas" pasos={[
          { nombre: "Descargar las respuestas", detalle: d.descarga ? cuando(d.descarga.en) : d.ultima ? "Listo" : "Pendiente", hecho: Boolean(d.descarga ?? d.ultima) },
          { nombre: "Analizarlas con IA", detalle: "Por fuera del panel. Más adelante podrá ser automático.", hecho: Boolean(d.ultima) },
          { nombre: "Subir las valoraciones", detalle: d.ultima ? cuando(d.ultima.en) : "Pendiente", hecho: Boolean(d.ultima) },
        ]} /> : null}
        <section className="caja se-cifras" aria-label="Valoración de las respuestas">
          {VALORES.map((k) => {
            const c = d.cifras[k] ?? 0, on = filtros.valor === k;
            return <Link key={k} className={on ? "se-cifra is-on" : "se-cifra"} aria-current={on ? "true" : undefined} scroll={false} href={ver({ valor: on ? undefined : k })}><span>{ESTADO_VALOR[k].varios}</span><b className={k === "si" ? "se-bien" : k === "no" ? "se-mal" : undefined}>{n(c)}</b><span className="sub-celda">{pct(c, d.enFase)} %</span></Link>;
          })}
          <div className="se-cifra"><span className="f2-marca"><ListChecks />Avance</span><b className="se-menor">{n(respondieron - por)} de {n(respondieron)}</b><span className="sub-celda">respuestas revisadas, {respondieron ? Math.floor(((respondieron - por) / respondieron) * 100) : 0}{"\u00a0"}%</span></div>
        </section>
        <FiltrosUrl accion={RUTA_FASE2} fijos={{ vista: "preguntas" }} cuenta={d.cuenta} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre o número de inscripción" }}
          valores={{ q: filtros.q, pais: filtros.pais, ciudad: filtros.ciudad, valor: filtros.valor, via: filtros.via }}
          grupos={[grupoLugar(p), { titulo: "Revisión", campos: [
            { nombre: "valor", etiqueta: "Valoración", tipo: "lista", opciones: VALORES.map((k) => ({ id: k, nombre: ESTADO_VALOR[k].nombre })) },
            { nombre: "via", etiqueta: "Cómo se revisó", tipo: "lista", opciones: [{ id: "mano", nombre: "A mano" }, { id: "archivo", nombre: "Con archivo" }] },
          ] }]} />
        <section className="caja tb-caja" aria-label="Respuestas a las preguntas">
          <div className="tb-cab" role="status"><b>{cuantas(d.cuenta)}</b><span className="se-suave">{n(d.enFase)} en la fase 2, sin contar repetidas</span></div>
          {!d.filas.length ? <NadieCoincide vista="preguntas" /> : (
            <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de respuestas"><table className="tbl tb">
              <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col">Preguntas</th><th scope="col">Valoración</th><th scope="col">Cómo se revisó</th><th scope="col"><span className="solo-lector">Abrir</span></th></tr></thead>
              <tbody>{d.filas.map((f) => (
                <tr key={f.id}>
                  <td className="tb-pri"><b>{f.nombre}</b><span className="sub-celda">{f.radicado}</span></td>
                  <td>{f.ciudad}<span className="sub-celda">{NOMBRE_PAIS[f.pais]}</span></td>
                  <td><span className="tb-et">Preguntas: </span><Marca si={f.valor !== "sin"} siTexto="Respondió las dos" sinTexto="Sin responder" /></td>
                  <td><span className={ESTADO_VALOR[f.valor].clase}>{ESTADO_VALOR[f.valor].nombre}</span>{f.valoracion?.motivo ? <span className="sub-celda">{f.valoracion.motivo}</span> : null}</td>
                  <td className={f.valoracion ? undefined : "tb-nada"}>{f.valoracion ? <><span className="tb-et">Revisión: </span>{f.valoracion.via === "mano" ? "A mano" : "Con archivo"}<span className="sub-celda">{f.valoracion.por}</span></> : null}</td>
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
