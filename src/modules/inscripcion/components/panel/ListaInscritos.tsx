// Lista de inscritos (rediseño del panel, dic. 2026): paginada en el servidor, con búsqueda,
// filtros en la URL y exportación con esos mismos filtros. El alcance por país se aplica en cada consulta.
import { ChevronLeft, ChevronRight, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import MenuExportar from "@/shared/ui/panel/MenuExportar";
import RefrescoAutomatico from "@/shared/ui/RefrescoAutomatico";
import { ALERTAS } from "../../config/alertas";
import { TEXTO_FILTRO_ALERTA, TEXTOS_PANEL as T, TAM_PAGINA, ZONAS } from "../../config/panel";
import { leerFormularios } from "../../formulario/leer";
import { listarInscritos } from "../../panel/consultas";
import { aQuery, hayFiltros, type AlcancePanel, type Filtros } from "../../panel/filtros";
import { nombreCiudad, nombreSede, nombreTipoDocumento, textoAlerta } from "../../panel/presentacion";
import { campoCiudad, campoPais, campoSede, camposFecha } from "./camposFiltro";
import "./tablero.css";
import "./inscritos.css";

// "always": en español, Intl no separa los miles de 4 cifras por defecto.
const formato = new Intl.NumberFormat("es", { useGrouping: "always" });
// Cada fila en la hora de su país.
const fecha = (iso: string, zona: string) =>
  new Intl.DateTimeFormat("es", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zona }).format(new Date(iso));

type Props = { alcance: AlcancePanel; filtros: Filtros; puedeExportar: boolean };

export default async function ListaInscritos({ alcance, filtros, puedeExportar }: Props) {
  const [{ filas, total, pagina, paginas }, formularios] = await Promise.all([listarInscritos(alcance, filtros), leerFormularios()]);
  const exportar = (tipo: "xlsx" | "csv") => {
    const q = aQuery({ ...filtros, pagina: 1 });
    return `/api/admin/exportar${q ? `${q}&` : "?"}formato=${tipo}`;
  };
  const alertas = [
    { id: "con", nombre: TEXTO_FILTRO_ALERTA.con },
    { id: "sin", nombre: TEXTO_FILTRO_ALERTA.sin },
    ...Object.entries(ALERTAS).map(([id, nombre]) => ({ id, nombre: nombre.split(" (")[0]! })),
  ];
  const desde = total ? (pagina - 1) * TAM_PAGINA + 1 : 0;
  const hasta = Math.min(total, pagina * TAM_PAGINA);
  const filtrado = hayFiltros(filtros);

  return (
    <>
      <RefrescoAutomatico />
      <div className="t-cab">
        <div>
          <h1>{T.inscritos}</h1>
          <p>{T.actualizado}</p>
        </div>
        {puedeExportar && total > 0 ? <MenuExportar excel={exportar("xlsx")} csv={exportar("csv")} /> : null}
      </div>

      <FiltrosUrl accion="/admin/inscritos" cuenta={total} unidad={["inscrito", "inscritos"]}
        busca={{ nombre: "q", placeholder: "Nombre, documento, correo o número" }}
        orden={{ nombre: "orden", defecto: "recientes", opciones: [{ id: "recientes", nombre: "Más recientes" }, { id: "antiguos", nombre: "Más antiguos" }, { id: "apellido", nombre: "Apellido (A–Z)" }] }}
        valores={{ q: filtros.q, pais: filtros.pais, sede: filtros.sede, ciudad: filtros.ciudad, vive: filtros.vive, desde: filtros.desde, hasta: filtros.hasta, menor: filtros.menor, alerta: filtros.alerta, correo: filtros.correo, orden: filtros.orden === "recientes" ? undefined : filtros.orden }}
        grupos={[
          { titulo: "Lugar", campos: [campoPais(alcance), campoSede(alcance, formularios), campoCiudad(alcance, formularios), { nombre: "vive", etiqueta: "Dónde vive", tipo: "lista", opciones: [{ id: "sede", nombre: "En la ciudad sede" }, { id: "otra", nombre: "En otra ciudad" }] }] },
          { titulo: "Fecha de inscripción", campos: camposFecha() },
          { titulo: "Persona", campos: [{ nombre: "menor", etiqueta: "Edad", tipo: "lista", opciones: [{ id: "si", nombre: "Menores de edad" }, { id: "no", nombre: "Mayores de edad" }] }, { nombre: "alerta", etiqueta: "Alertas", tipo: "lista", opciones: alertas }, { nombre: "correo", etiqueta: "Correo de confirmación", tipo: "lista", opciones: [{ id: "fallido", nombre: "No salió" }] }] },
        ]} />

      <section className="caja tb-caja" aria-label="Lista de inscritos">
        <div className="tb-cab" role="status">
          <b>{formato.format(total)} {total === 1 ? "inscrito" : "inscritos"}{filtrado ? " con estos filtros" : ""}</b>
        </div>
        {filas.length === 0 ? (
          <div className="estado">
            <Search />
            <h2 className="h-caja">{filtrado ? "Nada coincide con tu búsqueda" : "Todavía no hay inscripciones"}</h2>
            <p className="t-vacio">{filtrado ? "Prueba con menos filtros o con otra palabra." : "Cuando alguien se inscriba en tus países, aparecerá aquí."}</p>
            {filtrado ? <Link className="btn btn-borde" href="/admin/inscritos">Limpiar todo</Link> : null}
          </div>
        ) : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de inscritos">
            <table className="tbl tb">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Documento</th>
                  <th scope="col">País y sede</th>
                  <th scope="col">Vive en</th>
                  <th scope="col">Edad</th>
                  <th scope="col">Inscripción</th>
                  <th scope="col">Alertas</th>
                  <th scope="col"><span className="solo-lector">Abrir</span></th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id}>
                    <td className="tb-pri">
                      <Link className="enlace-fila" href={`/admin/inscritos/${f.id}`}>{f.apellidos}, {f.nombres}</Link>
                      <span className="sub-celda">{f.radicado}{f.repetida ? <span className="chip mini c-alerta i-repetida">Repetida</span> : null}</span>
                    </td>
                    <td className="i-num">
                      {f.documento}
                      <span className="sub-celda">{nombreTipoDocumento(f.pais, f.tipoDocumento)}</span>
                    </td>
                    <td>{NOMBRE_PAIS[f.pais]} · {f.sede ? nombreSede(f.pais, f.sede, formularios) : "sin sede"}</td>
                    <td>
                      <span className="tb-et">Vive en: </span>{nombreCiudad(f)}
                      {f.enSede ? null : <span className="sub-celda">otra ciudad</span>}
                    </td>
                    <td className="i-num">
                      {f.edad}<span className="tb-et"> años</span>{f.menor ? <span className="i-menor"> · menor</span> : null}
                    </td>
                    <td className="i-num">{fecha(f.creadoEn, ZONAS[f.pais].iana)}</td>
                    <td className={f.alertas.length ? undefined : "tb-nada"}>
                      {f.alertas.length ? <span className="i-alertas"><TriangleAlert />{f.alertas.map((a) => textoAlerta(a).split(" (")[0]).join(", ")}</span> : null}
                    </td>
                    <td className="tb-fin">
                      <Link className="btn-ico" href={`/admin/inscritos/${f.id}`} aria-label={`Abrir la ficha de ${f.nombres} ${f.apellidos}`} title="Abrir la ficha" prefetch={false}><ChevronRight /></Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {total > 0 ? (
          <nav className="tb-pie" aria-label="Páginas">
            <span>{formato.format(desde)} a {formato.format(hasta)} de {formato.format(total)}</span>
            <span className="tb-paginas">
              <span>Página {formato.format(pagina)} de {formato.format(paginas)}</span>
              {pagina > 1 ? <Link className="btn-ico" href={`/admin/inscritos${aQuery(filtros, { pagina: pagina - 1 })}`} aria-label="Página anterior" title="Página anterior"><ChevronLeft /></Link>
                : <span className="btn-ico" aria-hidden="true"><ChevronLeft /></span>}
              {pagina < paginas ? <Link className="btn-ico" href={`/admin/inscritos${aQuery(filtros, { pagina: pagina + 1 })}`} aria-label="Página siguiente" title="Página siguiente"><ChevronRight /></Link>
                : <span className="btn-ico" aria-hidden="true"><ChevronRight /></span>}
            </span>
          </nav>
        ) : null}
      </section>
    </>
  );
}
