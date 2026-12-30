// /admin/seleccion/contratos: en qué va cada contrato, por ciudad y por persona, y la lista de espera. Se firma en ZapSign.
import { ArrowLeft, CalendarClock, ChevronRight, CircleAlert, CircleCheck, ExternalLink, Eye, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { aLocal, horaDe } from "@/shared/config/calendario";
import { diaCorto, hoyBogota } from "@/shared/config/fases";
import { NOMBRE_PAIS, PAISES, TELEFONO_DE_PAIS, TELEFONOS } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import type { Titular } from "../calculo";
import { anios, cifra, conPunto, cuando, cuantas, ESTADOS, falta, mensajeWhatsapp, nombrePlantilla, numeroWhatsapp, RUTA, vistaEstado, ZAPSIGN_WEB, type Estado } from "../config";
import { aQuery, type Filtros } from "../filtros";
import { contexto, esDeDos, esMenor, estadoCiudad, novedad, plantillaPara, plantillasQueFaltan, porUnir, puedeDevolver, rarosDe, type Alcance, type Comentario, type Contexto, type Fuente, type Permisos, type Persona, type Una } from "../service";
import { coincide, mismoNombre } from "../texto";
import { AccionesEspera, FilaPersona, type VistaPersona } from "./Persona";
import { Actualizar, CambiarCiudad, Listo, RecordarPorCorreo } from "./Piezas";
import { Plantillas, Raros } from "./Plantillas";
import "./contratos.css";

const TAM = 25, /** Al abrir la página, una lectura más vieja se pone al día sola. */ VIEJA_MS = 10 * 60_000;
const enlace = (f: Partial<Filtros>): string => `${RUTA}${aQuery(f)}`;
/** «hoy, 10:14 a. m.» o la fecha completa. */
const reciente = (ms: number, ahora: number): string => (hoyBogota(ms) === hoyBogota(ahora) ? `hoy, ${horaDe(aLocal(ms, "col"))}` : cuando(ms));

type Props = { fuente: Fuente; alcance: Alcance; filtros: Filtros; permisos: Permisos; yo: string };
export default async function Contratos({ fuente, alcance, filtros: f, permisos, yo }: Props) {
  const c = await contexto(fuente, alcance), x = f.ciudad ? c.ciudades.find((y) => y.lugar.id === f.ciudad) : undefined;
  if (!c.ciudades.length) return <><div className="t-cab"><Titulo /></div><section className="caja"><div className="estado"><CalendarClock /><h2 className="h-caja">Todavía no hay ciudades confirmadas</h2><p className="t-vacio">El seguimiento empieza cuando se confirma la selección final de una ciudad.</p><Link className="btn btn-borde" href="/admin/seleccion/final">Ir a Selección final</Link></div></section></>;
  const lugares = (await fuente.lugares()).filter((l) => alcance.paises.includes(l.pais) && !l.id.endsWith("|otra")), faltan = plantillasQueFaltan(c), raros = permisos.cupos ? rarosDe(c, alcance) : [];
  const plantillas = (texto?: string) => <Plantillas plantillas={c.config.plantillas.filter((p) => alcance.paises.includes(p.pais))} revision={c.config.revision} paises={PAISES.filter((p) => alcance.paises.includes(p))} ciudades={lugares} administra={permisos.plantillas} texto={texto} />;
  const acciones = permisos.cupos ? <>{plantillas()}{!x && permisos.plantillas && !c.sinConexion ? <RecordarPorCorreo /> : null}<a className="btn btn-primario" href={ZAPSIGN_WEB} target="_blank" rel="noopener"><ExternalLink />Abrir ZapSign</a></> : null;
  const avisos = <><Listo /><Zapsign c={c} />
    {permisos.cupos ? null : <div className="kt-gris"><Eye /><span>Puedes escribir por WhatsApp a quienes les falta firmar y anotar el seguimiento de cada persona.</span></div>}
    {permisos.cupos && faltan.length ? <div className="d-alerta" role="note"><TriangleAlert /><div className="kt-crece"><b>{faltan.length === 1 ? `Falta la plantilla de ${nombrePlantilla(faltan[0]!)}` : `Faltan ${cifra(faltan.length)} plantillas`}</b><div>Sin el enlace no se puede enviar el contrato a esas personas.</div></div>{plantillas("Ver plantillas")}</div> : null}
    {raros.length ? <div className="d-alerta" role="note"><TriangleAlert /><div className="kt-crece"><b>{cuantas(raros.length, "documento de ZapSign sin reconocer", "documentos de ZapSign sin reconocer")}</b><div>No sabemos de quién son, por eso no cambian ningún estado.</div></div>
      <Raros personas={porUnir(c).map(({ id, lugar }) => ({ id, nombre: `${c.gente.get(id)?.nombre ?? id}, ${lugar.nombre}` })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))}
        raros={raros.map(({ doc: d, motivo, sugerida }) => { const p = d.lectura?.participante; return { token: d.token, nombre: p?.nombre || "Sin nombre", motivo: conPunto(p?.ciudad ? `${motivo}. Ciudad: ${p.ciudad}` : motivo), detalle: p?.firmadoEn ? `Firmado el ${cuando(p.firmadoEn)}` : `Empezado el ${cuando(d.creadoEn)}`, sugerida: sugerida && porUnir(c).some((y) => y.id === sugerida) ? sugerida : "" }; })} /></div> : null}</>;
  if (x) return <UnaCiudad {...{ c, x, f, fuente, alcance, permisos, yo, acciones, avisos }} />;
  const suma = (k: Estado) => c.ciudades.reduce((t, y) => t + y.s.cuenta[k], 0);
  return (
    <>
      <div className="t-cab"><Titulo /><div className="kt-acciones">{acciones}</div></div>{avisos}
      <section className="caja tb-caja" aria-label="Resumen"><Cifras c={c} de={suma} q={c.ciudades.reduce((t, y) => t + y.s.q, 0)} /></section>
      <section className="caja tb-caja" aria-label="Por ciudad"><div className="kt-cab"><h2 className="h-caja">Por ciudad</h2></div>
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de contratos por ciudad"><table className="tbl tb kt-ciudades"><thead><tr><th scope="col">Ciudad</th><th scope="col">Firmados</th><th scope="col" className="num">Falta firmar</th><th scope="col" className="num">{c.sinDatos ? "Sin datos" : "Sin empezar"}</th><th scope="col" className="num">Rechazados o vencidos</th><th scope="col" className="num">En espera</th><th scope="col">Estado</th><th scope="col"><span className="solo-lector">Ver ciudad</span></th></tr></thead>
          <tbody>{[...c.ciudades].sort((a, b) => b.s.porPasar - a.s.porPasar).map((y) => { const e = estadoCiudad(y, c.sinDatos), href = enlace({ ciudad: y.lugar.id }), { s } = y, k = s.cuenta; return (
            <tr key={y.lugar.id}><td className="tb-pri"><span className="kt-ciudad"><Bandera pais={y.lugar.pais} /><Link href={href}>{y.lugar.nombre}</Link></span></td><td>{c.nadaLeido ? <><span className="tb-et">Firmados: </span>{NO_SE}</> : <span className="kt-lleno"><Segmentos x={y} />{cifra(k.fir)} de {cifra(s.q)}<span className="tb-et">&nbsp;firmados</span></span>}</td><td className="num"><span className="tb-et">Falta firmar: </span>{c.nadaLeido ? NO_SE : cifra(k.env + k.una)}</td><td className="num"><span className="tb-et">{c.sinDatos ? "Sin datos" : "Sin empezar"}: </span>{cifra(k.por)}</td><td className="num"><span className="tb-et">Rechazados o vencidos: </span>{c.nadaLeido ? NO_SE : s.porPasar ? <b>{cifra(s.porPasar)}</b> : 0}</td><td className="num"><span className="tb-et">En espera: </span>{cifra(s.disponibles.length)}</td><td><span className={e[1]}>{e[0]}</span></td>
              <td className="tb-fin"><Link className="btn-ico" href={href} aria-label={`Ver ${y.lugar.nombre}`} title={`Ver ${y.lugar.nombre}`}><ChevronRight /></Link></td></tr>); })}</tbody></table></div></section>
    </>
  );
}
/** Nunca se ha leído ZapSign: un cero sería falso. */
const NO_SE = <><span aria-hidden="true">—</span><span className="solo-lector">no se sabe</span></>;
const Titulo = () => <div><h1>Contratos</h1><p>Cada persona llena y firma su contrato en ZapSign. Aquí ves en qué va cada una.</p></div>;
function Zapsign({ c }: { c: Contexto }) {
  const { leidoEn, fallo } = c.config, en = leidoEn?.getTime(), vieja = !en || c.ahora - en > VIEJA_MS;
  const termino = c.limite !== null && c.ahora >= c.limite && c.hasta ? ` El plazo para firmar terminó el ${conPunto(diaCorto(c.hasta))} El panel no sabe quién alcanzó a firmar: revísalo en ZapSign antes de pasar un cupo.` : "";
  if (c.sinConexion) return <div className="d-alerta" role="note"><TriangleAlert /><div className="kt-crece"><b>ZapSign todavía no está conectado</b><div>{c.sinConexion}{termino}</div></div></div>;
  if (fallo) return <div className="aviso-err" role="alert"><CircleAlert /><div className="kt-crece"><b>ZapSign no responde</b><div>{en ? `Los estados que ves son de ${conPunto(reciente(en, c.ahora))} ` : ""}Se ponen al día solos cuando vuelva la conexión.</div></div><Actualizar texto="Intentar otra vez" solo={vieja && c.ahora - fallo.getTime() > VIEJA_MS} /></div>;
  return <div className="kt-lectura">{en ? <><CircleCheck /><span role="status">Conectado a ZapSign. Última actualización: {reciente(en, c.ahora)}</span></> : <span role="status">Leyendo los contratos de ZapSign por primera vez…</span>}<Actualizar solo={vieja} /></div>;
}
function Cifras({ c, de, q }: { c: Contexto; de: (k: Estado) => number; q: number }) {
  const una = de("una"), si = (v: string) => (c.nadaLeido ? NO_SE : v), l = [["Firmados", si(`${cifra(de("fir"))} de ${cifra(q)}`), "kt-ok", ""], ["Falta firmar", si(cifra(de("env") + una)), "kt-info", una ? `${cifra(una)} con una firma` : ""], [c.sinDatos ? "Sin datos" : "Sin empezar", cifra(de("por")), "kt-no", ""], ["Rechazados o vencidos", si(cifra(de("rec") + de("ven"))), "kt-ama", ""]] as const;
  return <dl className="kt-cifras kt-4">{l.map(([n, v, clase, d]) => <div key={n}><dt><span aria-hidden="true" className={`kt-punto ${clase}`} />{n}</dt><dd className="kt-cifra">{v}</dd>{d ? <dd className="kt-suave">{d}</dd> : null}</div>)}</dl>;
}
function Segmentos({ x: { s }, ancho }: { x: Una; ancho?: boolean }) {
  return <span aria-hidden="true" className={ancho ? "kt-segmentos kt-todo" : "kt-segmentos"}>{([["kt-ok", s.cuenta.fir], ["kt-info", s.cuenta.env + s.cuenta.una], ["kt-ama", s.porPasar]] as const).map(([k, n]) => (n ? <span key={k} className={k} style={{ width: `${(n / s.q) * 100}%` }} /> : null))}</span>;
}

// ---------- Una ciudad ----------

type PropsCiudad = Omit<Props, "filtros"> & { c: Contexto; x: Una; f: Filtros; acciones: React.ReactNode; avisos: React.ReactNode };
async function UnaCiudad({ c, x, f, fuente, alcance, permisos, yo, acciones, avisos }: PropsCiudad) {
  const { lugar, s } = x, e = estadoCiudad(x, c.sinDatos), { rec, ven } = s.cuenta;
  const motivo = [rec ? cuantas(rec, "persona rechazó", "personas rechazaron") : "", ven ? `${rec ? "a" : "A"} ${cuantas(ven, "persona se le pasó", "personas se les pasó")} la fecha para firmar` : ""].filter(Boolean).join(" y ");
  return <>
    <div className="t-cab"><div className="kt-tit"><Link className="btn-ico" href={RUTA} aria-label="Volver a todas las ciudades" title="Volver a todas las ciudades"><ArrowLeft /></Link>
      <div><div className="kt-fila-t"><Bandera pais={lugar.pais} /><h1>{lugar.nombre}</h1><span className={e[1]}>{e[0]}</span></div><p>Contratos y lista de espera</p></div></div>
      <div className="kt-acciones"><CambiarCiudad valor={lugar.id} opciones={c.ciudades.map((y) => ({ id: y.lugar.id, nombre: y.lugar.nombre }))} />{acciones}</div></div>
    {avisos}
    {s.completa ? <div className="aviso-panel ok"><CircleCheck /><div className="kt-crece"><b>{s.q === 1 ? "Firmó la única persona" : `Firmaron las ${cifra(s.q)} personas`} con cupo en {lugar.nombre}</b><div>La lista de espera ya no hace falta en esta ciudad.</div></div></div> : null}
    {s.porPasar ? <div className="d-alerta" role="note"><TriangleAlert /><div className="kt-crece"><b>{cuantas(s.porPasar, "cupo está", "cupos están")} por pasar</b><div>{motivo}.</div></div></div> : null}
    <section className="caja tb-caja" aria-label="Avance"><div className="kt-barra"><Segmentos x={x} ancho /></div><Cifras c={c} de={(k) => s.cuenta[k]} q={s.q} /></section>
    <nav aria-label="Listas de la ciudad"><ul className="kt-tabs">{([["con", "Contratos", s.q], ["esp", "Lista de espera", s.disponibles.length]] as const).map(([t, n, q]) => <li key={t}><Link href={enlace({ ciudad: lugar.id, tab: t })} aria-current={f.tab === t ? "page" : undefined} scroll={false}>{n}<span>{cifra(q)}</span></Link></li>)}</ul></nav>
    {f.tab === "con" ? <DeLaCiudad {...{ c, x, f, permisos, yo }} seguimiento={await fuente.seguimiento(s.titulares.map((t) => t.f.id))} /> : <EnEspera {...{ c, x, f, permisos }} ve={!x.final.reservado || alcance.verSensibles} gente={await fuente.personas(s.espera.map((y) => y.id))} />}
  </>;
}

const ORDEN: Estado[] = ["rec", "ven", "por", "una", "env", "fir", "pas"];
type Comun = { c: Contexto; x: Una; f: Filtros; permisos: Permisos };
function DeLaCiudad({ c, x, f, permisos, yo, seguimiento }: Comun & { yo: string; seguimiento: Map<string, Comentario[]> }) {
  const { lugar, s } = x;
  const filas = s.titulares.map((t) => ({ t, p: c.gente.get(t.f.id), notas: seguimiento.get(t.f.id) ?? [] })).filter(({ t, p, notas }) => (!f.estado || t.estado === f.estado) && (!f.seguimiento || Boolean(notas.length) === (f.seguimiento === "si")) && (!f.firma || (p && esDeDos(c, p) === (f.firma === "acu"))) && coincide(f.q, p?.nombre ?? "", p?.radicado ?? "", c.docs.get(t.f.id)?.lectura?.acudiente?.nombre ?? "")).sort((a, b) => ORDEN.indexOf(a.t.estado) - ORDEN.indexOf(b.t.estado));
  const { hoja, pie } = paginar(filas, f);
  return <>
    <FiltrosUrl accion={RUTA} fijos={{ ciudad: lugar.id }} cuenta={filas.length} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre, inscripción o acudiente" }} valores={{ q: f.q, estado: f.estado, seguimiento: f.seguimiento, firma: f.firma }}
      grupos={[{ titulo: "Contrato", campos: [{ nombre: "estado", etiqueta: "Estado", tipo: "lista", opciones: ESTADOS.map((k) => ({ id: k, nombre: vistaEstado(k, c.sinDatos).nombre })) }, { nombre: "seguimiento", etiqueta: "Seguimiento", tipo: "lista", opciones: [{ id: "no", nombre: "Sin seguimiento" }, { id: "si", nombre: "Con seguimiento" }] }, { nombre: "firma", etiqueta: "Quién firma", tipo: "lista", opciones: [{ id: "per", nombre: "Solo la persona" }, { id: "acu", nombre: "La persona y su acudiente" }] }] }]} />
    <section className="caja tb-caja" aria-label="Contratos"><div className="tb-cab" role="status"><b>{cuantas(filas.length, "persona", "personas")}</b></div>
      {!hoja.length ? <Vacio hay limpiar={enlace({ ciudad: lugar.id })} /> : <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de contratos de la ciudad"><table className="tbl tb"><thead><tr><th scope="col">Persona</th><th scope="col">Quién firma</th><th scope="col">Estado</th><th scope="col">Novedad</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
        <tbody>{hoja.map(({ t, p, notas }) => { const dos = p ? esDeDos(c, p) : false, [ultima] = notas; return (
          <tr key={t.f.id}><FilaPersona v={vistaDe(c, x, t, p, notas, permisos, yo)}>
            <td><span className="tb-et">Firma: </span>{dos ? "La persona y su acudiente" : "La persona"}{dos ? <span className="sub-celda">{c.docs.get(t.f.id)?.lectura?.acudiente?.nombre || (c.sinDatos ? "Sin datos de ZapSign" : "Falta que escriba sus datos")}</span> : null}</td><td><span className={vistaEstado(t.estado, c.sinDatos).chip}>{vistaEstado(t.estado, c.sinDatos).nombre}</span></td>
            <td>{novedad(c, t)}{ultima ? <span className="sub-celda">Seguimiento: {cuando(ultima.en)}</span> : falta(t.estado) ? <span className="sub-celda">Sin seguimiento</span> : null}</td>
          </FilaPersona></tr>); })}</tbody></table></div>}{pie}</section>
  </>;
}
function vistaDe(c: Contexto, x: Una, t: Titular, p: Persona | undefined, notas: Comentario[], permisos: Permisos, yo: string): VistaPersona {
  const { lugar, s } = x, d = c.docs.get(t.f.id), l = d?.lectura, a = l?.acudiente, dos = p ? esDeDos(c, p) : false, nombre = p?.nombre ?? "Inscripción borrada", otra = (id: string) => c.gente.get(id)?.nombre ?? "otra persona";
  const { edad, plantilla } = p ? plantillaPara(c, lugar, p) : { edad: "may" as const, plantilla: undefined }, linea: VistaPersona["linea"] = [], pon = (texto: string, en: Date | number | undefined, tipo: "ok" | "falta" | "mal" = en ? "ok" : "falta") => linea.push({ texto, cuando: en ? cuando(en) : "Pendiente", tipo });
  if (t.recibio) pon(`Recibió el cupo de ${otra(t.recibio.de)}`, t.recibio.en);
  if (d) pon("Llenó sus datos", d.creadoEn); else if (!t.paso) linea.push(c.sinDatos ? { texto: "No se sabe si ya llenó y firmó el contrato", cuando: "Revísalo en ZapSign", tipo: "falta" } : { texto: "Falta que llene y firme el contrato", cuando: "Pendiente", tipo: "falta" });
  if (l && !l.rechazado) { pon(dos ? `Firma de ${nombre}` : "Firma", l.participante.firmadoEn); if (dos) pon(`Firma de ${a?.nombre || "su acudiente"}${a?.nombre ? ", acudiente" : ""}`, a?.firmadoEn); }
  if (l?.rechazado) linea.push({ texto: "Rechazó la firma", cuando: l.motivo ?? "Sin motivo escrito", tipo: "mal" });
  if (t.estado === "ven") linea.push({ texto: "Se venció el plazo para firmar", cuando: c.hasta ? `El ${diaCorto(c.hasta)}` : "", tipo: "mal" });
  if (t.duda) linea.push({ texto: "Terminó el plazo para firmar", cuando: c.hasta ? `El ${diaCorto(c.hasta)}` : "", tipo: "falta" });
  if (t.paso) linea.push({ texto: `El cupo pasó a ${otra(t.paso.a)}, por ${t.paso.por}`, cuando: `${t.paso.motivo ? `${conPunto(cuando(t.paso.en))} Sin conexión a ZapSign. Motivo: ${t.paso.motivo}` : cuando(t.paso.en)}`, tipo: "ok" });
  const numero = p && falta(t.estado) && permisos.comenta ? numeroWhatsapp(p.pais, p.telefono) : "", contacto = p?.acudiente, distinto = dos && contacto && !(a?.nombre && mismoNombre(a.nombre, contacto.nombre));
  // Los monitores ven el celular del participante para escribirle, pero no correos ni los datos de contacto del acudiente.
  return {
    id: t.f.id, nombre, lugar: lugar.id, ciudad: lugar.nombre, revision: x.mov.revision, estado: t.estado, linea, detalle: p ? `${p.radicado} · ${anios(p.fechaNacimiento, c.hoy)} años${esMenor(p, c.hoy) ? " (menor de edad)" : ""}` : "",
    comentarios: notas.map((n) => ({ id: n.id, por: n.por, cuando: cuando(n.en), texto: n.texto })),
    firman: [{ nombre, que: dos ? "Participante" : "Firma solo la persona", datos: p ? [...(permisos.cupos ? [p.correo] : []), ...(permisos.cupos || permisos.comenta ? [p.telefono] : [])] : [] }, ...(dos ? [a?.nombre ? { nombre: a.nombre, que: "Acudiente, según el contrato", datos: permisos.cupos && a.correo ? [a.correo] : [] } : { nombre: "Su acudiente", que: c.sinDatos ? "Sus datos están en ZapSign, si la persona ya llenó el contrato" : "Sus datos aparecen cuando la persona llene el contrato", datos: [] }] : [])],
    contacto: distinto ? `En la inscripción puso como contacto a ${contacto.nombre} (${contacto.relacion.toLowerCase()}). ${a?.nombre ? "Para el contrato vale quien aparece en ZapSign." : "Puede ser otra persona la que firme."}` : "",
    plantilla: { nombre: nombrePlantilla({ pais: lugar.pais, edad }, plantilla?.lugar ? lugar.nombre : undefined), url: plantilla?.url ?? null },
    whatsapp: p && numero ? { numero, visible: `+${numero}`, pais: numero.startsWith(TELEFONOS[TELEFONO_DE_PAIS[p.pais]].indicativo) ? `Indicativo de ${NOMBRE_PAIS[p.pais]}.` : "Es de otro país.", mensaje: mensajeWhatsapp({ nombre: p.nombres.split(" ")[0]!, yo: yo.split(" ")[0]!, estado: t.estado, ...(a?.nombre ? { acudiente: a.nombre } : {}), hasta: c.hasta && !(c.limite !== null && c.ahora >= c.limite) ? diaCorto(c.hasta) : null, ...(plantilla ? { enlace: plantilla.url } : {}), sinDatos: c.sinDatos, ...(t.duda && c.hasta ? { termino: diaCorto(c.hasta) } : {}) }) } : null,
    pasa: permisos.cupos && t.estado !== "fir" && t.estado !== "pas", devuelve: permisos.cupos && t.paso && puedeDevolver(s, t) ? otra(t.paso.a) : null, abierto: t.real === "env" || t.real === "una", zapsign: permisos.cupos && Boolean(d), sinDatos: c.sinDatos, sinConexion: Boolean(c.sinConexion), comenta: permisos.comenta,
  };
}

function EnEspera({ c, x, f, permisos, ve, gente }: Comun & { ve: boolean; gente: Map<string, Persona> }) {
  const { lugar, s, mov } = x, primera = s.disponibles[0]?.id;
  const filas = s.espera.map((r, i) => ({ r, n: i + 1, p: gente.get(r.id) })).filter(({ r, p }) => (!f.estudios || r[f.estudios]) && (!f.edad || (p && esMenor(p, c.hoy) === (f.edad === "men"))) && (!f.cupo || Boolean(mov.no[r.id]) === (f.cupo === "si")) && coincide(f.q, p?.nombre ?? "", p?.radicado ?? ""));
  const { hoja, pie } = paginar(filas, f);
  return <>
    <FiltrosUrl accion={RUTA} fijos={{ ciudad: lugar.id, tab: "esp" }} cuenta={filas.length} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre o número de inscripción" }} valores={{ q: f.q, estudios: f.estudios, edad: f.edad, cupo: f.cupo }}
      grupos={[{ titulo: "Persona", campos: [{ nombre: "estudios", etiqueta: "Estudios", tipo: "lista", opciones: [{ id: "col", nombre: "Estudiante de colegio" }, { id: "bac", nombre: "Bachiller" }] }, { nombre: "edad", etiqueta: "Edad", tipo: "lista", opciones: [{ id: "men", nombre: "Menor de edad" }, { id: "may", nombre: "Mayor de edad" }] }, { nombre: "cupo", etiqueta: "Cupo", tipo: "lista", opciones: [{ id: "si", nombre: "No lo aceptó" }, { id: "no", nombre: "Sigue en espera" }] }] }]} />
    <section className="caja tb-caja" aria-label="Lista de espera"><div className="tb-cab" role="status"><b>{cuantas(filas.length, "persona", "personas")}</b></div>
      {!hoja.length ? <Vacio hay={s.espera.length > 0} limpiar={enlace({ ciudad: lugar.id, tab: "esp" })} /> : <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de la lista de espera"><table className="tbl tb kt-personas"><thead><tr><th scope="col"><span aria-label="Puesto">N.º</span></th><th scope="col">Persona</th><th scope="col">Estudios</th>{ve ? <th scope="col" className="num">Puntaje</th> : null}<th scope="col">Estado</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
        <tbody>{hoja.map(({ r, n, p }) => { const no = mov.no[r.id], [texto, clase] = no ? ["No aceptó", "chip c-mal"] : r.id === primera ? ["Primera", "chip c-info"] : ["En espera", "chip c-no"], nombre = p?.nombre ?? "Inscripción borrada"; return (
          <tr key={r.id}><td className="kt-n"><b>{cifra(n)}</b></td><td className="tb-pri"><Link className="kt-enlace" href={`/admin/inscritos/${r.id}`}>{nombre}</Link>{p ? <span className="sub-celda">{p.radicado} · {anios(p.fechaNacimiento, c.hoy)} años</span> : null}</td><td>{r.col ? "Colegio" : "Bachiller"}</td>{ve ? <td className="num"><b>{cifra(r.total)}</b><span className="tb-et"> puntos</span></td> : null}
            <td><span className={clase}>{texto}</span>{no ? <span className="sub-celda">{cuando(no.en)}, {no.por}</span> : null}</td><td className="tb-fin">{permisos.cupos ? <AccionesEspera id={r.id} nombre={nombre} lugar={lugar.id} revision={mov.revision} no={Boolean(no)} /> : null}</td></tr>); })}</tbody></table></div>}{pie}</section>
  </>;
}

const Vacio = ({ hay, limpiar }: { hay: boolean; limpiar: string }) => hay ? <div className="estado"><Search /><h2 className="h-caja">Nada coincide con tu búsqueda</h2><p className="t-vacio">Prueba con menos filtros o con otra palabra.</p><Link className="btn btn-borde" href={limpiar}>Limpiar todo</Link></div> : <div className="estado"><h2 className="h-caja">Nadie está en lista de espera</h2></div>;
function paginar<T>(l: T[], f: Filtros) {
  const paginas = Math.max(1, Math.ceil(l.length / TAM)), n = Math.min(f.pagina, paginas), ir = (k: number) => enlace({ ...f, pagina: k });
  return {
    hoja: l.slice((n - 1) * TAM, n * TAM),
    pie: l.length > TAM ? <nav className="tb-pie" aria-label="Páginas"><span>{cifra((n - 1) * TAM + 1)} a {cifra(Math.min(l.length, n * TAM))} de {cifra(l.length)}</span><span className="tb-paginas"><span>Página {n} de {paginas}</span>{n > 1 ? <Link className="btn btn-texto" href={ir(n - 1)}>Anterior</Link> : null}{n < paginas ? <Link className="btn btn-texto" href={ir(n + 1)}>Siguiente</Link> : null}</span></nav> : null,
  };
}
