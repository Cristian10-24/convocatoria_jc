// Fase 2, «Accesos» (diseño aprobado, dic. 2026): quién tiene usuario, contraseña y enlace para la prueba. El alcance por
// país se aplica en el servidor y la lista nunca trae credenciales: solo si la persona tiene acceso.
import { ChevronLeft, ChevronRight, Info, KeyRound, ListChecks, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { FASE_2, rango } from "@/shared/config/fases";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { fechasDe } from "@/shared/convocatoria/fases";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { ESTADO_ACCESO, ESTADOS, TAM_PAGINA_ACCESOS } from "../accesos/config";
import { aQueryAccesos, type FiltrosAccesos } from "../accesos/filtros";
import { listarAccesos } from "../accesos/service";
import type { Alcance, Personas } from "../tipos";
import AccionesAccesos from "./AccionesAccesos";
import VerAcceso from "./VerAcceso";
import "./seleccion.css";

const RUTA = "/admin/seleccion/fase-2";
const numero = new Intl.NumberFormat("es", { useGrouping: "always" });
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));
const porcentaje = (n: number, total: number) => { const p = total ? (n / total) * 100 : 0; return p > 0 && p < 1 ? "Menos de 1 %" : `${Math.round(p)} %`; };

type Props = { personas: Personas; alcance: Alcance; filtros: FiltrosAccesos; gestiona: boolean };

export default async function ListaAccesos({ personas, alcance, filtros, gestiona }: Props) {
  const [d, fechas] = await Promise.all([listarAccesos(personas, alcance, filtros), fechasDe(FASE_2)]);
  const pag = (n: number) => `${RUTA}${aQueryAccesos(filtros, { pagina: n })}`;
  return (
    <>
      <div className="t-cab">
        <div>
          <h1>Accesos a la prueba</h1>
          <p>Fase 2, {rango(fechas)}. Usuario, contraseña y enlace de cada persona que pasó la fase 1.</p>
        </div>
        {gestiona && d.enFase > 0 ? <AccionesAccesos sin={d.cifras.sin} con={d.cifras.con} repetidas={d.cifras.repetida} comparten={d.comparten} configurada={d.configurada} descargada={Boolean(d.descarga)} ultima={d.ultima} /> : null}
      </div>
      {gestiona && !d.configurada ? (
        <div className="d-alerta" role="note"><TriangleAlert /><div><b>Falta una configuración para cargar accesos</b><p className="se-p">Hay que agregar la variable ACCESOS_CLAVE en Vercel y volver a desplegar. Con ella se cifran las contraseñas.</p></div></div>
      ) : null}

      {d.enFase === 0 ? (
        <section className="caja">
          <div className="estado">
            <ListChecks />
            <h2 className="h-caja">Todavía no hay nadie en la fase 2</h2>
            <p className="t-vacio">Aquí aparecen las personas cuando se confirma quién pasa la fase 1.</p>
          </div>
        </section>
      ) : (
        <>
          <section className="caja se-cifras" aria-label="Resumen de los accesos">
            {ESTADOS.map((e) => {
              const activo = filtros.acceso === e;
              return (
                <Link key={e} className={activo ? "se-cifra is-on" : "se-cifra"} aria-current={activo ? "true" : undefined} scroll={false} href={`${RUTA}${aQueryAccesos(filtros, { acceso: activo ? undefined : e })}`}>
                  <span>{ESTADO_ACCESO[e].varios}</span><b>{numero.format(d.cifras[e])}</b><span className="sub-celda">{porcentaje(d.cifras[e], d.enFase)}</span>
                </Link>
              );
            })}
            {/* La descarga incluye todos los países: solo la ve quien la hace. */}
            {gestiona ? <div className="se-cifra">
              <span>Última descarga</span><b className="se-menor">{d.descarga ? cuando(d.descarga.en) : "Ninguna"}</b>
              <span className="sub-celda">{d.descarga ? `${numero.format(d.descarga.personas)} ${d.descarga.personas === 1 ? "persona" : "personas"}, ${d.descarga.por}` : "La lista no se ha descargado"}</span>
            </div> : null}
          </section>
          {gestiona && d.ultima && d.cifras.sin > 0 && !filtros.acceso ? (
            <div className="aviso-info"><KeyRound /><span><b>{numero.format(d.cifras.sin)} {d.cifras.sin === 1 ? "persona" : "personas"} todavía sin acceso.</b> Descarga solo esas personas, crea sus usuarios en la plataforma y sube el archivo.</span></div>
          ) : null}
          {!gestiona ? <div className="aviso-info"><Info /><span>Puedes ver quién tiene acceso. Solo Administración descarga la lista, carga los accesos y ve las contraseñas.</span></div> : null}

          <FiltrosUrl accion={RUTA} cuenta={d.total} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre o número de inscripción" }}
            valores={{ q: filtros.q, acceso: filtros.acceso, correo: filtros.correo, pais: filtros.pais, ciudad: filtros.ciudad }}
            grupos={[
              { titulo: "Acceso", campos: [
                { nombre: "acceso", etiqueta: "Acceso a la prueba", tipo: "lista", opciones: ESTADOS.map((e) => ({ id: e, nombre: ESTADO_ACCESO[e].nombre })) },
                { nombre: "correo", etiqueta: "Correo", tipo: "lista", opciones: [{ id: "compartido", nombre: "Compartido con otra persona" }] },
              ] },
              { titulo: "Ubicación", campos: [
                { nombre: "pais", etiqueta: "País", tipo: "lista", opciones: alcance.paises.length > 1 ? alcance.paises.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) : [] },
                { nombre: "ciudad", etiqueta: "Ciudad", tipo: "lista", depende: "pais", opciones: d.ciudades },
              ] },
            ]} />

          <section className="caja tb-caja" aria-label="Personas en la fase 2">
            <div className="tb-cab" role="status"><b>{numero.format(d.total)} {d.total === 1 ? "persona" : "personas"}</b><span className="se-suave">{numero.format(d.enFase)} pasaron la fase 1</span></div>
            {d.filas.length === 0 ? (
              <div className="estado">
                <Search /><h2 className="h-caja">Nadie coincide con tu búsqueda</h2><p className="t-vacio">Prueba con menos filtros o con otra palabra.</p>
                <Link className="btn btn-borde" href={RUTA}>Limpiar todo</Link>
              </div>
            ) : (
              <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de accesos">
                <table className="tbl tb">
                  <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col">Correo</th><th scope="col">Acceso a la prueba</th>{gestiona ? <th scope="col"><span className="solo-lector">Ver acceso</span></th> : null}</tr></thead>
                  <tbody>
                    {d.filas.map((f) => (
                      <tr key={f.id}>
                        <td className="tb-pri"><Link className="enlace-fila" href={`/admin/inscritos/${f.id}`} prefetch={false}>{f.nombre}</Link><span className="sub-celda">{f.radicado}</span></td>
                        <td>{f.ciudad}<span className="sub-celda">{NOMBRE_PAIS[f.pais]}</span></td>
                        <td className={f.comparte ? undefined : "tb-nada"}>{f.comparte ? "Compartido" : "Propio"}{f.comparte ? <span className="tb-et"> con otra persona</span> : null}</td>
                        <td><span className={ESTADO_ACCESO[f.estado].clase}>{ESTADO_ACCESO[f.estado].nombre}</span></td>
                        {gestiona ? <td className="tb-fin">{f.tiene ? <VerAcceso id={f.id} nombre={f.nombre} radicado={f.radicado} /> : null}</td> : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {d.total > 0 ? (
              <nav className="tb-pie" aria-label="Páginas">
                <span>{numero.format((d.pagina - 1) * TAM_PAGINA_ACCESOS + 1)} a {numero.format(Math.min(d.total, d.pagina * TAM_PAGINA_ACCESOS))} de {numero.format(d.total)}</span>
                <span className="tb-paginas">
                  <span>Página {numero.format(d.pagina)} de {numero.format(d.paginas)}</span>
                  {d.pagina > 1 ? <Link className="btn-ico" href={pag(d.pagina - 1)} aria-label="Página anterior" title="Página anterior"><ChevronLeft /></Link> : <span className="btn-ico" aria-hidden="true"><ChevronLeft /></span>}
                  {d.pagina < d.paginas ? <Link className="btn-ico" href={pag(d.pagina + 1)} aria-label="Página siguiente" title="Página siguiente"><ChevronRight /></Link> : <span className="btn-ico" aria-hidden="true"><ChevronRight /></span>}
                </span>
              </nav>
            ) : null}
          </section>
        </>
      )}
    </>
  );
}
