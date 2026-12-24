// Fase 2, «Accesos» (diseño aprobado, dic. 2026): quién tiene usuario, contraseña y enlace para la prueba. El alcance por
// país se aplica en el servidor y la lista nunca trae credenciales: solo si la persona tiene acceso.
import { Info, KeyRound, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { EJEMPLO } from "@/shared/correos/armar";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { ESTADO_ACCESO, ESTADOS, TAM_PAGINA_ACCESOS } from "../accesos/config";
import { aQueryAccesos, type FiltrosAccesos } from "../accesos/filtros";
import { listarAccesos } from "../accesos/service";
import { ESTADO_CORREO, ESTADOS_CORREO } from "../fase2/config";
import { correoAcceso } from "../fase2/correos";
import { mensajeAcceso } from "../fase2/envio";
import type { Personas } from "../tipos";
import AccionesAccesos from "./AccionesAccesos";
import { Marco, NadieEnLaFase, Proceso, RUTA_FASE2 as RUTA, type PropsVista } from "./MarcoFase2";
import Paginacion from "./Paginacion";
import VerAcceso from "./VerAcceso";

const numero = new Intl.NumberFormat("es", { useGrouping: "always" });
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));
const porcentaje = (n: number, total: number) => { const p = total ? (n / total) * 100 : 0; return p > 0 && p < 1 ? "Menos de 1 %" : `${Math.round(p)} %`; };

/** El correo real, con datos inventados. */
async function muestraCorreo() {
  const { asunto, html } = correoAcceso({ para: "ejemplo@ejemplo.org", nombre: EJEMPLO.nombre!, ciudad: EJEMPLO.ciudad!, pagina: "#", acceso: { usuario: EJEMPLO.usuario!, clave: EJEMPLO["contraseña"]!, enlace: "#" }, mensaje: await mensajeAcceso() });
  return { asunto, html };
}

export default async function ListaAccesos(p: PropsVista & { personas: Personas; filtros: FiltrosAccesos }) {
  const { personas, alcance, filtros, permisos, v } = p, gestiona = permisos.archivos;
  const d = await listarAccesos(personas, alcance, filtros, gestiona), faltan = d.correos.por + d.correos.fallido, mal = d.correos.fallido;
  return (
    <Marco {...p} activa="accesos" acciones={gestiona && !v.confirmada && d.enFase > 0 ? <AccionesAccesos sin={d.cifras.sin} con={d.cifras.con} repetidas={d.cifras.repetida} comparten={d.comparten} configurada={d.configurada} descargada={Boolean(d.descarga)} ultima={d.ultima}
      correos={{ faltan, impedimento: d.impedimento, muestra: await muestraCorreo() }} /> : null}>
      {gestiona && !d.configurada ? (
        <div className="d-alerta" role="note"><TriangleAlert /><div><b>Falta una configuración para cargar accesos</b><p className="se-p">Hay que agregar la variable ACCESOS_CLAVE en Vercel y volver a desplegar. Con ella se cifran las contraseñas.</p></div></div>
      ) : null}

      {d.enFase === 0 ? <NadieEnLaFase /> : (
        <>
          {gestiona ? <Proceso numero={1} titulo="Accesos a la prueba" pasos={[
            { nombre: "Descargar la lista", detalle: d.descarga ? cuando(d.descarga.en) : d.ultima ? "Listo" : "Pendiente", hecho: Boolean(d.descarga ?? d.ultima) },
            { nombre: "Crear los usuarios", detalle: "En la plataforma de la prueba", hecho: Boolean(d.ultima) },
            { nombre: "Subir los accesos", detalle: d.ultima ? cuando(d.ultima.en) : "Pendiente", hecho: Boolean(d.ultima) },
            { nombre: "Enviar el correo", detalle: !d.cifras.con ? "Pendiente" : faltan ? `Falta a ${numero.format(faltan)} ${faltan === 1 ? "persona" : "personas"}` : "Enviado a quienes tienen acceso", hecho: d.cifras.con > 0 && !faltan },
          ]} /> : null}
          <section className="caja se-cifras" aria-label="Resumen de los accesos">
            {ESTADOS.map((e) => {
              const activo = filtros.acceso === e;
              return (
                <Link key={e} className={activo ? "se-cifra is-on" : "se-cifra"} aria-current={activo ? "true" : undefined} scroll={false} href={`${RUTA}${aQueryAccesos(filtros, { acceso: activo ? undefined : e })}`}>
                  <span>{ESTADO_ACCESO[e].varios}</span><b>{numero.format(d.cifras[e])}</b><span className="sub-celda">{porcentaje(d.cifras[e], d.enFase)}</span>
                </Link>
              );
            })}
            <div className="se-cifra"><span>Correo con el acceso</span><b className="se-menor">{numero.format(d.correos.enviado)} de {numero.format(d.cifras.con)}</b>
              <span className="sub-celda">{mal ? `${numero.format(mal)} no ${mal === 1 ? "se entregó" : "se entregaron"}` : "enviados"}</span></div>
          </section>
          {gestiona && d.ultima && d.cifras.sin > 0 && !filtros.acceso ? (
            <div className="aviso-info"><KeyRound /><span><b>{numero.format(d.cifras.sin)} {d.cifras.sin === 1 ? "persona" : "personas"} todavía sin acceso.</b> Descarga solo esas personas, crea sus usuarios en la plataforma y sube el archivo.</span></div>
          ) : null}
          {!gestiona ? <div className="aviso-info"><Info /><span>Puedes ver quién tiene acceso. Solo Administración descarga la lista, carga los accesos, envía los correos y ve las contraseñas.</span></div> : null}

          <FiltrosUrl accion={RUTA} fijos={{ vista: "accesos" }} cuenta={d.total} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre o número de inscripción" }}
            valores={{ q: filtros.q, acceso: filtros.acceso, envio: filtros.envio, correo: filtros.correo, pais: filtros.pais, ciudad: filtros.ciudad }}
            grupos={[
              { titulo: "Acceso", campos: [
                { nombre: "acceso", etiqueta: "Acceso a la prueba", tipo: "lista", opciones: ESTADOS.map((e) => ({ id: e, nombre: ESTADO_ACCESO[e].nombre })) },
                { nombre: "envio", etiqueta: "Correo con el acceso", tipo: "lista", opciones: ESTADOS_CORREO.map((e) => ({ id: e, nombre: ESTADO_CORREO[e].nombre })) },
                { nombre: "correo", etiqueta: "Dirección de correo", tipo: "lista", opciones: [{ id: "compartido", nombre: "Compartido con otra persona" }] },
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
                <Link className="btn btn-borde" href={`${RUTA}?vista=accesos`}>Limpiar todo</Link>
              </div>
            ) : (
              <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de accesos">
                <table className="tbl tb">
                  <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col">Correo con el acceso</th><th scope="col">Fase en la que va</th><th scope="col">Acceso a la prueba</th>{gestiona ? <th scope="col"><span className="solo-lector">Ver acceso</span></th> : null}</tr></thead>
                  <tbody>
                    {d.filas.map((f) => (
                      <tr key={f.id}>
                        <td className="tb-pri"><Link className="enlace-fila" href={`/admin/inscritos/${f.id}`} prefetch={false}>{f.nombre}</Link><span className="sub-celda">{f.radicado}</span></td>
                        <td>{f.ciudad}<span className="sub-celda">{NOMBRE_PAIS[f.pais]}</span></td>
                        <td className={f.envio || f.comparte ? undefined : "tb-nada"}>{f.envio ? <><span className="tb-et">Correo: </span><span className={ESTADO_CORREO[f.envio.estado].clase}>{ESTADO_CORREO[f.envio.estado].nombre}</span>{f.envio.en ? <span className="sub-celda">{cuando(f.envio.en)}</span> : null}</> : null}{f.comparte ? <span className="sub-celda">Comparte el correo con otra persona</span> : null}</td>
                        <td><span className={f.fase === 3 ? "chip c-si" : "chip c-info"}>Fase {f.fase}</span></td>
                        <td><span className={ESTADO_ACCESO[f.estado].clase}>{ESTADO_ACCESO[f.estado].nombre}</span></td>
                        {gestiona ? <td className="tb-fin">{f.tiene ? <VerAcceso id={f.id} nombre={f.nombre} radicado={f.radicado} correo={f.correo ?? ""} envio={f.envio} impedimento={d.impedimento} /> : null}</td> : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Paginacion pagina={d.pagina} paginas={d.paginas} cuenta={d.total} tam={TAM_PAGINA_ACCESOS} ir={(n) => `${RUTA}${aQueryAccesos(filtros, { pagina: n })}`} />
          </section>
        </>
      )}
    </Marco>
  );
}
