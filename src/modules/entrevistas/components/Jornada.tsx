// /admin/seleccion/entrevistas/:n: una jornada, con su horario y equipo, y la hoja General de cada panel.
import { ArrowLeft, CircleAlert, CloudCheck, Printer, TriangleAlert, WifiOff } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import RefrescoAutomatico from "@/shared/ui/RefrescoAutomatico";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { citaHora, enJornada, inicioTurno, tramos, turnoDe } from "../agenda";
import { cuantas, cuando, enumerar, ESTADO_JORNADA, ESTADO_PERSONA, horaLegible, nombreDe, NOMBRE_PUBLICO, NOMBRE_PUESTO, nombrePanel, PRINCIPALES, PUESTOS, unDecimal, type Jornada as J } from "../config";
import { coincide, type Filtros } from "../filtros";
import { textoCambios } from "../jurado";
import { completa } from "../notas";
import { ciudadDe, contexto, destinosDe, estadoJornada, filaEn, filasDe, hojasViejas, jornadaEn, lugarDe, nombreJurado, noSale, paraCrear, porRevisar, sinConexion, type Alcance, type Contexto, type Fuente } from "../service";
import { aQuien, NadieCoincide } from "./Entrevistas";
import { CerrarNotas, EditarJornada } from "./Formularios";
import Exportar from "./Exportar";
import Horario, { type PanelVista } from "./Horario";
import Listo from "./Listo";
import { Pestanas, RUTA, type Permisos } from "./Marco";
import { rutaFicha } from "./ruta";
import Revisar, { type PorRevisar } from "./Revisar";
import "./entrevistas.css";

export default async function Jornada({ fuente, alcance, n, filtros: f, permisos }: { fuente: Fuente; alcance: Alcance; n: number; filtros: Filtros; permisos: Permisos }) {
  const c = await contexto(fuente), j = jornadaEn(c, alcance, n);
  if (!j || !c.personas) return null;
  const estado = estadoJornada(c, j), E = ESTADO_JORNADA[estado], ruta = `${RUTA}/${n}`, general = f.ver === "general", ids = enJornada(j), revisar = porRevisar(c, n), filas = j.paneles.flatMap((_, p) => filasDe(c, j, p)), incompletas = filas.filter((x) => ["inc", "duda"].includes(x.fila.estado)).length;
  const cambiaron = permisos.organiza && estado !== "cer" ? j.paneles.flatMap((_, p) => { const l = hojasViejas(c, j, p); return l.length ? [{ p, l }] : []; }) : [], ultimoConGente = j.paneles.findLastIndex((p) => p.turnos.some((t) => t.length));
  return (
    <>
      <div className="t-cab en-cab"><div className="en-volver"><Link className="btn-ico" href={RUTA} aria-label="Volver a las jornadas" title="Volver a las jornadas"><ArrowLeft /></Link><div><h1>{j.codigo} <span className={E.clase}>{E.nombre}</span></h1><p>{cuando(j)} · {enumerar(j.ciudades.map(ciudadDe(c)))} · {NOMBRE_PUBLICO[j.publico]} · {cuantas(ids.length, "persona", "personas")}</p></div></div>
        <div className="en-acciones">
          {permisos.organiza && estado === "prog" ? <EditarJornada datos={paraCrear(c, alcance)} jornada={{ n, codigo: j.codigo, pais: j.pais, ciudades: j.ciudades, publico: j.publico, horario: j.horario, hora: j.hora, dia: j.dia, paneles: j.paneles.length, minimo: Math.max(1, ultimoConGente + 1), eliminable: !c.leidas.length, personas: ids.length }} /> : null}
          {permisos.organiza ? <Link className={["prog", "cur"].includes(estado) ? "btn btn-primario" : "btn btn-borde"} href={`${ruta}/hojas`}><Printer />Imprimir hojas</Link> : null}
          {permisos.exporta ? <Exportar n={n} paneles={j.paneles.length} /> : null}
          {permisos.organiza && ["fin", "cer"].includes(estado) ? <CerrarNotas n={n} codigo={j.codigo} revision={c.agenda.revision} cerrada={estado === "cer"} incompletas={incompletas} revisar={revisar.length} /> : null}
        </div>
      </div>
      {estado === "cur" ? <RefrescoAutomatico segundos={20} /> : null}
      <Listo />
      {cambiaron.map(({ p, l }) => { const viejo = l.reduce((a, b) => (a.v < b.v ? a : b)); return (
        <div key={p} className="d-alerta" role="note"><TriangleAlert /><div className="en-aviso"><div><b>El {nombrePanel(p)} cambió después de imprimir sus hojas</b><p className="en-p">{textoCambios(j.paneles[p]!, viejo.v, j, p, (id) => { const x = c.personas!.get(id); return x ? nombreDe(x) : "Una persona"; }).slice(0, 4).join(" ")} {l.length === 1 ? `La hoja de ${NOMBRE_PUESTO[viejo.puesto]}` : "Las hojas"} del {fechaHora(aLocal(viejo.en.getTime(), "col"))} {l.length === 1 ? "es" : "son"} la versión {viejo.v}.</p></div><Link className="btn btn-borde" href={`${ruta}/hojas?que=pan&panel=${p}`}><Printer />Imprimir otra vez</Link></div></div>); })}
      {revisar.length && permisos.organiza ? <Revisar n={n} codigo={j.codigo} lista={revisar.slice(0, 40).map((x): PorRevisar => { const persona = c.personas!.get(x.persona), dentro = j.paneles[x.panel]?.turnos.some((t) => t.includes(x.persona)) ?? false; return { id: x.id, panel: x.panel, persona: x.persona, puesto: x.puesto, nombre: persona ? nombreDe(persona) : "Persona retirada", campo: x.campo, actual: x.actual, llego: x.a, quien: x.nombre, cuando: fechaHora(aLocal(x.en.getTime(), "col")), motivo: x.pendiente!, dentro }; })} total={revisar.length} /> : null}
      <Pestanas nombre="Hojas de la jornada" lista={[{ href: ruta, texto: "Horario y equipo", activa: !general }, { href: `${ruta}?ver=general`, texto: "General", activa: general }]} />
      {general ? <General c={c} j={j} f={f} permisos={permisos} ruta={ruta} /> : <Horario {...vista(c, j, permisos)} organiza={permisos.organiza} revision={c.agenda.revision} destinos={permisos.organiza ? destinosDe(c, alcance) : []} />}
    </>
  );
}

/** Lo que muestra el horario: al navegador no llega nada más. */
function vista(c: Contexto, j: J, permisos: Permisos) {
  const T = tramos(c.w.config, j.hora), jurado = (id: string) => ({ id, nombre: nombreJurado(c, id), org: c.agenda.jurados[id]?.org ?? "" });
  const paneles = j.paneles.map((panel, p): PanelVista => ({
    enlace: panel.enlace, sustituye: panel.sustituye ?? null, sinSenal: Object.fromEntries(sinConexion(c, j, p).map((x) => [x.puesto, x.texto])), equipo: Object.fromEntries(PUESTOS.map((k) => [k, panel.equipo[k].map(jurado)])) as PanelVista["equipo"],
    turnos: panel.turnos.map((ids, i) => { const t = { j, p, s: i + 1, hora: T[i]!.hora }; return { grupo: turnoDe(j, p, i + 1), lugar: lugarDe(c, ids), personas: ids.flatMap((id) => { const x = c.personas!.get(id); return x ? [{ p: aQuien(x), grado: x.grado, colegio: x.colegio, estado: filaEn(c, t, id).estado, sale: permisos.organiza && !noSale(c, t, id) }] : []; }) }; }),
  }));
  return { jornada: { n: j.n, codigo: j.codigo, pais: j.pais, dia: j.dia, horario: j.horario, hora: j.hora, estado: estadoJornada(c, j) }, config: c.w.config, ahora: c.w.ahora, paneles, jurados: permisos.organiza ? [...c.jurados.values()].filter((u) => u.activo).map((u) => jurado(u.id)) : [] };
}

function General({ c, j, f, permisos, ruta }: { c: Contexto; j: J; f: Filtros; permisos: Permisos; ruta: string }) {
  const p = Math.min(f.panel, j.paneles.length - 1), panel = j.paneles[p]!, porPanel = j.paneles.map((_, i) => filasDe(c, j, i)), todas = porPanel[p]!, fijos = { ver: "general", ...(p ? { panel: String(p) } : {}) }, nota = (k: (typeof PUESTOS)[number], id: string) => c.notas.get(`${j.n}|${p}|${id}`)?.[k];
  const lista = todas.filter((x) => { const y = c.personas!.get(x.id)!; return (!f.persona || x.fila.estado === f.persona) && (!f.turno || x.t.s === f.turno) && coincide(f.q, nombreDe(y), y.radicado); });
  const empezaron = todas.filter((x) => x.fila.estado !== "no" && c.w.ahora >= inicioTurno(x.t)), incompletas = todas.filter((x) => x.fila.estado === "inc").length, dudas = todas.filter((x) => x.fila.estado === "duda").length, sinRed = new Map(sinConexion(c, j, p).map((x) => [x.puesto, x.texto])), curso = estadoJornada(c, j) === "cur", limpiar = `${ruta}?${new URLSearchParams(fijos)}`;
  const guion = (n: number, estado: string) => (["no", "pen"].includes(estado) || !n ? "–" : String(n));
  return <>
    {j.paneles.length > 1 ? <nav className="en-pans" aria-label="Panel">{porPanel.map((l, i) => { const mal = l.filter((x) => x.fila.estado === "inc").length; return <Link key={i} href={`${ruta}?ver=general${i ? `&panel=${i}` : ""}`} aria-current={i === p ? "page" : undefined}>{nombrePanel(i)}{mal ? <span className="en-mal">{cuantas(mal, "incompleta", "incompletas")}</span> : null}</Link>; })}</nav> : null}
    {incompletas && !f.persona ? <div className="aviso-err" role="status"><CircleAlert /><div className="en-aviso"><div><b>{incompletas === 1 ? "Falta una nota de una persona" : `Faltan notas de ${incompletas} personas en este panel`}</b><p className="en-p">{j.cerrada ? "Las notas están cerradas. Ábrelas para que el jurado las complete." : "Avísale al jurado. Puede completarlas en su tabla hasta que cierres las notas."}</p></div><Link className="btn btn-borde" href={`${limpiar}&persona=inc`}>Ver solo esas</Link></div></div> : null}
    {dudas && !f.persona ? <div className="d-alerta" role="status"><TriangleAlert /><div className="en-aviso"><div><b>{cuantas(dudas, "persona marcada como ausente tiene", "personas marcadas como ausentes tienen")} notas</b><p className="en-p">El puntaje no se calcula hasta que el Soporte corrija la asistencia o los jurados borren las notas.</p></div><Link className="btn btn-borde" href={`${limpiar}&persona=duda`}>Ver solo esas</Link></div></div> : null}
    <section className="caja en-puestos" aria-label="Avance de cada puesto">{PUESTOS.map((k) => {
      const suma = k !== "sop", hechas = empezaron.filter((x) => (suma ? completa(nota(k, x.id)) : nota("sop", x.id)?.pre)).length, falta = sinRed.get(k), bien = !falta && (hechas >= empezaron.length || curso || !suma), fin = c.senales.get(`${j.n}|${p}|${k}`)?.fin;
      return <div key={k}><span className="en-suave">{NOMBRE_PUESTO[k]}{suma ? "" : panel.sustituye ? ` · Cubre a ${NOMBRE_PUESTO[panel.sustituye]}` : " · No suma"}</span><b>{enumerar(panel.equipo[k].map((u) => nombreJurado(c, u))) || "Sin asignar"}</b><span className={falta ? "en-av ama" : bien ? "en-av ok" : "en-av mal"}>{falta ? <WifiOff /> : bien ? <CloudCheck /> : <CircleAlert />}{hechas} de {empezaron.length} {suma ? "personas" : "con asistencia"}</span>{falta ? <span className="en-ama">{falta}</span> : fin ? <span className="en-suave">Terminó su tabla</span> : null}</div>;
    })}</section>
    <FiltrosUrl accion={ruta} fijos={fijos} cuenta={lista.length} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Persona" }} valores={{ q: f.q, persona: f.persona, turno: f.turno?.toString() }}
      grupos={[{ titulo: "Persona", campos: [{ nombre: "persona", etiqueta: "Estado", tipo: "lista", opciones: Object.entries(ESTADO_PERSONA).map(([id, e]) => ({ id, nombre: e.nombre })) }, { nombre: "turno", etiqueta: "Turno", tipo: "lista", opciones: panel.turnos.map((_, i) => ({ id: String(i + 1), nombre: `S${i + 1}` })) }] }]} />
    <section className="caja tb-caja" aria-label="Hoja General"><div className="tb-cab" role="status"><b>{cuantas(lista.length, "persona", "personas")}</b><span className="en-suave">Total: Capitán + Jurado 1 + Jurado 2, de 45. Puntaje: total ÷ 45 × 100.</span></div>
      {!todas.length ? <div className="estado"><h2 className="h-caja">Este panel no tiene personas</h2></div> : !lista.length ? <NadieCoincide limpiar={limpiar} /> : <div className="en-hoja-m"><table className="en-hoja gen">
        <thead><tr><th scope="col">Nombres</th><th scope="col" className="en-op">Apellidos</th><th scope="col" className="en-op">Grado</th>{permisos.organiza ? <th scope="col" className="en-op">Celular</th> : null}<th scope="col" className="en-op">Grupo</th><th scope="col" className="en-op">Cita</th>{(["Cap.", "J1", "J2"] as const).map((corto, i) => <th key={corto} scope="col" className="c"><span className="en-largo">{NOMBRE_PUESTO[PRINCIPALES[i]!]}</span><span className="en-corto">{corto}</span></th>)}<th scope="col" className="c">Total</th><th scope="col" className="c en-op">Puntaje</th><th scope="col" className="en-op">Estado</th><th scope="col" className="en-op">Disponibilidad</th></tr></thead>
        <tbody>{lista.map((x, i) => { const y = c.personas!.get(x.id)!, { fila } = x, E = ESTADO_PERSONA[fila.estado], cita = horaLegible(citaHora(c.w.config, x.t.hora)), grupo = turnoDe(j, p, x.t.s); return (
          <tr key={x.id} className={`${i && lista[i - 1]!.t.s !== x.t.s ? "nt " : ""}${fila.estado === "ok" ? "okk" : ""}`}>
            <td className="nm"><Link href={rutaFicha(x.id)} aria-label={`Ver la ficha de ${nombreDe(y)}`}>{y.nombres}<span className="en-ver"> {y.apellidos}</span></Link><span className="en-ver en-suave">{grupo} · {cita}</span></td><td className="en-op">{y.apellidos}</td><td className="en-op">{y.grado}</td>{permisos.organiza ? <td className="en-op en-fijo">{y.celular}</td> : null}<td className="en-op en-fijo">{grupo}</td><td className="en-op en-fijo">{cita}</td>
            {PRINCIPALES.map((k, q) => <td key={k} className={`c${fila.estado === "inc" && !completa(nota(k, x.id)) ? " falta" : ""}`}><b>{guion(fila.sumas[q]!, fila.estado)}</b></td>)}<td className="c to">{guion(fila.total, fila.estado)}</td><td className="c to en-op">{fila.puntaje === null ? "–" : unDecimal(fila.puntaje)}</td>
            <td className="ec"><span className={E.clase}>{E.nombre}</span>{fila.falta ? <span className="en-mal">{fila.falta}</span> : null}</td><td className="en-op en-peq">{fila.dis}</td>
          </tr>); })}</tbody></table></div>}
    </section>
  </>;
}
