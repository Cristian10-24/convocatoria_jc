// «Posibles duplicados» (diseño aprobado, dic. 2026): grupos de inscripciones que comparten datos, primero los que faltan
// por revisar. El alcance por país se aplica en el servidor (panel/revision.ts).
import { ChevronLeft, ChevronRight, CircleCheck, Eye, Search } from "lucide-react";
import Link from "next/link";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { ESTADO_GRUPO, MOTIVO, SOLO_LECTURA } from "../../config/duplicados";
import { TAM_PAGINA } from "../../config/panel";
import type { AlcancePanel } from "../../panel/filtros";
import { aQueryDuplicados, MOTIVOS, type FiltrosDuplicados } from "../../panel/filtrosDuplicados";
import { listarDuplicados, type FilaDuplicado } from "../../panel/revision";
import { campoPais } from "./camposFiltro";
import { fechaHoraDe } from "./fechasDuplicados";
import "./inscritos.css";
import "./duplicados.css";

const formato = new Intl.NumberFormat("es", { useGrouping: "always" });
const enFrase = (texto: string) => texto.charAt(0).toLowerCase() + texto.slice(1);
const acompanantes = (f: FilaDuplicado) => (f.cantidad > 2 ? `y ${f.cantidad - 1} más` : f.otra ? `y ${f.otra}` : "y otra de otro país");

type Props = { alcance: AlcancePanel; filtros: FiltrosDuplicados; puedeDecidir: boolean };

export default async function ListaDuplicados({ alcance, filtros, puedeDecidir }: Props) {
  const { filas, total, porRevisar, hay, pagina, paginas } = await listarDuplicados(alcance, filtros);
  const pag = (n: number) => `/admin/duplicados${aQueryDuplicados(filtros, n)}`;
  return (
    <>
      <div className="t-cab">
        <div>
          <h1>Posibles duplicados</h1>
          <p>Inscripciones que comparten datos. Es una señal: nada se borra ni se bloquea solo.</p>
        </div>
      </div>
      {puedeDecidir ? null : <div className="du-lee"><Eye /><span>{SOLO_LECTURA}</span></div>}

      {!hay ? (
        <section className="caja">
          <div className="estado du-nada">
            <CircleCheck />
            <h2 className="h-caja">No hay posibles duplicados</h2>
            <p className="t-vacio">Si una inscripción comparte documento, nombre, correo o WhatsApp con otra, aparece aquí.</p>
          </div>
        </section>
      ) : (
        <>
          <FiltrosUrl accion="/admin/duplicados" cuenta={total} unidad={["grupo", "grupos"]}
            busca={{ nombre: "q", placeholder: "Nombre, documento, correo o número" }}
            valores={{ q: filtros.q, motivo: filtros.motivo, revision: filtros.revision, pais: filtros.pais }}
            grupos={[{ titulo: "Grupo", campos: [
              { nombre: "motivo", etiqueta: "Qué coincide", tipo: "lista", opciones: MOTIVOS.map((m) => ({ id: m, nombre: MOTIVO[m].nombre })) },
              { nombre: "revision", etiqueta: "Estado", tipo: "lista", opciones: [{ id: "por_revisar", nombre: "Por revisar" }, { id: "revisado", nombre: "Revisado" }] },
              campoPais(alcance),
            ] }]} />

          <section className="caja tb-caja" aria-label="Grupos">
            <div className="tb-cab" role="status">
              <b>{formato.format(total)} {total === 1 ? "grupo" : "grupos"}</b>
              <span className="du-suave">{porRevisar ? `${formato.format(porRevisar)} por revisar` : "Todo revisado"}</span>
            </div>
            {filas.length === 0 ? (
              <div className="estado">
                <Search />
                <h2 className="h-caja">Nada coincide con tu búsqueda</h2>
                <p className="t-vacio">Prueba con menos filtros o con otra palabra.</p>
                <Link className="btn btn-borde" href="/admin/duplicados">Limpiar todo</Link>
              </div>
            ) : (
              <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de posibles duplicados">
                <table className="tbl tb">
                  <thead>
                    <tr>
                      <th scope="col">Personas</th>
                      <th scope="col">Qué coincide</th>
                      <th scope="col" className="du-num">Inscripciones</th>
                      <th scope="col" className="du-pais">País</th>
                      <th scope="col">Última inscripción</th>
                      <th scope="col">Estado</th>
                      <th scope="col"><span className="solo-lector">Revisar</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f) => {
                      const href = `/admin/duplicados/${f.id}${aQueryDuplicados(filtros)}`;
                      const estado = ESTADO_GRUPO[f.decision?.tipo ?? "pendiente"];
                      const [principal, ...demas] = f.motivos;
                      return (
                        <tr key={f.id}>
                          <td className="tb-pri">
                            <Link className="enlace-fila" href={href} prefetch={false}>{f.nombre}</Link>
                            <span className="sub-celda">{acompanantes(f)}</span>
                          </td>
                          <td className="du-motivo">
                            {MOTIVO[principal!].nombre}
                            {demas.length ? <span className="sub-celda">También: {demas.map((m) => enFrase(MOTIVO[m].nombre)).join(", ")}</span> : null}
                          </td>
                          <td className="du-num">{f.cantidad}<span className="tb-et"> inscripciones</span></td>
                          <td className="du-pais">{f.paises.map((p) => NOMBRE_PAIS[p]).join(", ")}</td>
                          <td><span className="tb-et">Última: </span>{fechaHoraDe(f.ultima.en, f.ultima.pais)}</td>
                          <td>
                            <span className={estado.clase}>{estado.nombre}</span>
                            {f.decision ? <span className="sub-celda">{f.decision.por}, {fechaHoraDe(f.decision.en).split(",")[0]}</span> : null}
                          </td>
                          <td className="tb-fin">
                            <Link className="btn-ico" href={href} aria-label={`Revisar a ${f.nombre}`} title="Revisar" prefetch={false}><ChevronRight /></Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {total > 0 ? (
              <nav className="tb-pie" aria-label="Páginas">
                <span>{formato.format((pagina - 1) * TAM_PAGINA + 1)} a {formato.format(Math.min(total, pagina * TAM_PAGINA))} de {formato.format(total)}</span>
                <span className="tb-paginas">
                  <span>Página {formato.format(pagina)} de {formato.format(paginas)}</span>
                  {pagina > 1 ? <Link className="btn-ico" href={pag(pagina - 1)} aria-label="Página anterior" title="Página anterior"><ChevronLeft /></Link>
                    : <span className="btn-ico" aria-hidden="true"><ChevronLeft /></span>}
                  {pagina < paginas ? <Link className="btn-ico" href={pag(pagina + 1)} aria-label="Página siguiente" title="Página siguiente"><ChevronRight /></Link>
                    : <span className="btn-ico" aria-hidden="true"><ChevronRight /></span>}
                </span>
              </nav>
            ) : null}
          </section>
        </>
      )}
    </>
  );
}
