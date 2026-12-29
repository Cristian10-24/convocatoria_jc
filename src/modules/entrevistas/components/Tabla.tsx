"use client";
// /admin/jurado/:n: la tabla de puntuación, como la hoja de cálculo de siempre. La nota se escribe en la casilla con las teclas 1 a
// 5 y el cursor avanza solo. Cada cambio se guarda solo, también sin conexión.
import { ArrowDown, ArrowRight, BookOpen, CalendarDays, Check, CircleAlert, CircleCheck, CloudCheck, CloudUpload, Eraser, History, Info, Keyboard, Lock, LogIn, Pencil, Printer, TriangleAlert, UserRoundCheck, UserRoundX, Video, WifiOff, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { cuantas, DISPONIBILIDADES, enumerar, ESCALA, horaLegible, MAX_COMENTARIO, nombreDe, NOMBRE_PUBLICO, NOMBRE_PUESTO, RUTA_JURADO } from "../config";
import { aLocal } from "@/shared/config/calendario";
import type { MiCambio, PersonaTabla, Tabla as Datos } from "../jurado";
import { CAMPOS_NOTA, completa, NOMBRE_CAMPO, notasDe, porCompletar, sumaDe, textoValor, VACIOS, type Campo, type Valores } from "../notas";
import { pedir } from "./peticiones";
import { enviarJurado, useMesa } from "./useMesa";

const CINCO = [5, 4, 3, 2, 1];
const horaDe = (ms: number) => horaLegible(aLocal(ms, "col").slice(11, 16));
const cambios = (n: number) => cuantas(n, "cambio", "cambios");
/** La siguiente casilla en el orden de la tabla. */
function mover(el: HTMLElement, paso: number) { const l = [...(el.closest("table")?.querySelectorAll<HTMLElement>("[data-nota]") ?? [])]; l[l.indexOf(el) + paso]?.focus(); }

export default function Tabla({ inicial, yo, nombre }: { inicial: Datos; yo: string; nombre: string }) {
  const router = useRouter(), { mesa, estado: e, girar } = useMesa(yo, inicial), t = e.tabla, espera = useRef<number | undefined>(undefined);
  const [ahora, setAhora] = useState(inicial.ahora), [sel, setSel] = useState<{ k: string; arriba: boolean } | null>(null), [papel, setPapel] = useState(false), [cajon, setCajon] = useState<"" | "guia" | "cambios" | "persona" | "faltan">(""), [persona, setPersona] = useState(0), [conf, setConf] = useState<"" | "fin" | "sop">(""), [ocupado, setOcupado] = useState(false), [error, setError] = useState("");
  useEffect(() => { const id = window.setInterval(() => setAhora(Date.now() + mesa.ver().desfase), 5_000); return () => window.clearInterval(id); }, [mesa]);
  useEffect(() => { if (!sel) return; const cerrar = (x: PointerEvent) => { if (!(x.target as HTMLElement).closest("td.nq")) setSel(null); }; document.addEventListener("pointerdown", cerrar); return () => document.removeEventListener("pointerdown", cerrar); }, [sel]);

  const sop = t.puesto === "sop", cap = t.puesto === "cap", cerrada = t.estado === "cer", abierta = ahora >= t.abreEn, edita = abierta && !cerrada && !t.terminada, marca = t.marcaAsistencia;
  const poner = (id: string, campo: Campo, v: string | number) => { mesa.poner(id, campo, v); window.clearTimeout(espera.current); espera.current = window.setTimeout(() => girar(), campo === "com" ? 900 : 150); };
  const nota = (id: string): Valores => e.notas[id] ?? VACIOS, ausente = (id: string) => e.presencia[id] === "no";
  const vienen = t.personas.filter((p) => !ausente(p.id)), lista = (id: string) => (t.escribeEn === "sop" ? Boolean(e.presencia[id]) : completa(nota(id))), hechas = vienen.filter((p) => lista(p.id)).length + (t.escribeEn === "sop" ? t.personas.length - vienen.length : 0), total = t.escribeEn === "sop" ? t.personas.length : vienen.length, faltan = porCompletar({ ...t, notas: e.notas, presencia: e.presencia });
  const turno = t.turnos.find((x) => ahora >= x.desde && ahora < x.hasta), sigue = t.turnos.find((x) => ahora < x.desde), quedan = turno ? Math.ceil((turno.hasta - ahora) / 60_000) : 0;
  const [tT, tD] = turno ? [`Turno S${turno.s}`, `${horaLegible(turno.hora)} a ${horaLegible(turno.fin)} · Quedan ${quedan} min`] : sigue ? (sigue.s === 1 ? [`Empieza a las ${horaLegible(sigue.hora)}`, `Conexión del equipo a las ${horaLegible(t.conexion)}`] : ["Descanso", `Vuelve a las ${horaLegible(sigue.hora)}`]) : ["Terminaron los turnos", "Revisa que no falte ninguna nota"];

  async function hacer(a: Parameters<typeof enviarJurado>[1], despues: () => void = () => {}) {
    setOcupado(true); setError("");
    // Antes de terminar o de cambiar de puesto, primero llega lo que falta por enviar.
    const envio = await mesa.girar(), r = envio && !mesa.ver().pendientes ? await enviarJurado(t.n, a) : { ok: false as const, status: 0, mensaje: "No hay conexión. Tus notas están en este equipo: inténtalo cuando vuelva." };
    if (r.ok) { await mesa.girar(); despues(); } else setError(r.mensaje);
    setOcupado(false); girar(15_000);
  }
  function tecla(ev: KeyboardEvent<HTMLButtonElement>, id: string, campo: (typeof CAMPOS_NOTA)[number]) {
    const el = ev.currentTarget, ir = { ArrowDown: 3, ArrowUp: -3, ArrowRight: 1, ArrowLeft: -1 }[ev.key];
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^[1-5]$/.test(ev.key)) { ev.preventDefault(); setSel(null); poner(id, campo, Number(ev.key)); mover(el, 1); }
    else if (ev.key === "Backspace" || ev.key === "Delete") { ev.preventDefault(); setSel(null); poner(id, campo, 0); }
    else if (ev.key === "Escape") setSel(null);
    else if (ir) { ev.preventDefault(); setSel(null); mover(el, ir); }
  }
  const primera = (id?: string) => { const l = [...document.querySelectorAll<HTMLElement>("[data-nota]")], z = l.find((x) => x.dataset.nota === "" && (!id || x.dataset.de === id)) ?? l.find((x) => x.dataset.de === id); z?.focus(); z?.scrollIntoView({ block: "center" }); };
  const nombreEn = (id: string) => { const p = t.personas.find((x) => x.id === id); return p ? nombreDe(p) : "Una persona"; }, choques = [...new Map(t.choques.map((x) => [`${x.persona}-${x.campo}`, x])).values()];
  const presente = (p: PersonaTabla, grande = false) => <div className={grande ? "en-pre grande" : "en-pre"} role="group" aria-label={`Asistencia de ${nombreDe(p)}`}>{(["si", "no"] as const).map((v) => { const on = e.presencia[p.id] === v; return <button key={v} type="button" className={v} aria-pressed={on} aria-label={v === "si" ? `${nombreDe(p)} está presente` : `${nombreDe(p)} no asistió`} disabled={!edita} onClick={() => poner(p.id, "pre", on ? "" : v)}>{v === "si" ? "Sí" : "No"}</button>; })}</div>;
  const dispo = (p: PersonaTabla, clase: string) => <select className={clase} aria-label={`Disponibilidad de ${nombreDe(p)}`} disabled={!edita} value={nota(p.id).dis} onChange={(x) => poner(p.id, "dis", x.target.value)}><option value="">Elegir</option>{DISPONIBILIDADES.map((d) => <option key={d}>{d}</option>)}</select>;
  const comenta = (p: PersonaTabla, grande = false) => {
    const comun = { "aria-label": `Comentario sobre ${nombreDe(p)}`, maxLength: MAX_COMENTARIO, disabled: !edita, value: nota(p.id).com };
    return grande ? <textarea className="input en-area" rows={2} {...comun} onChange={(x) => poner(p.id, "com", x.target.value)} /> : <input className="cm" type="text" {...comun} onChange={(x) => poner(p.id, "com", x.target.value)} />;
  };

  function casilla(p: PersonaTabla, campo: (typeof CAMPOS_NOTA)[number], q: number): ReactNode {
    const v = nota(p.id)[campo], k = `${p.id}-${campo}`, abre = sel?.k === k;
    return <td key={campo} className="nq"><button type="button" data-nota={v || ""} data-de={p.id} className={`nc${abre ? " ab" : ""}${e.casillas.has(k) && e.red === "red" ? " pe" : ""}${papel && !v ? " fa" : ""}`} aria-label={`Pregunta ${q + 1}, ${nombreDe(p)}: ${v ? `${v}, ${ESCALA[v]}` : "sin nota"}`} aria-haspopup="listbox" aria-expanded={abre} disabled={!edita}
      onClick={(x) => setSel(abre ? null : { k, arriba: x.currentTarget.getBoundingClientRect().bottom + 290 > window.innerHeight })} onKeyDown={(x) => tecla(x, p.id, campo)}>{v || ""}</button>
      {abre ? <div role="listbox" aria-label={`Nota de la pregunta ${q + 1}`} className={sel.arriba ? "en-notas arriba" : "en-notas"}>{CINCO.map((n) => <button key={n} type="button" role="option" aria-selected={v === n} onClick={() => { poner(p.id, campo, n); setSel(null); }}><b>{n}</b>{ESCALA[n]}</button>)}{v ? <button type="button" role="option" aria-selected={false} className="peligro" onClick={() => { poner(p.id, campo, 0); setSel(null); }}><Eraser />Borrar</button> : null}</div> : null}</td>;
  }
  const columnas = 11 + (cap ? 1 : 0) + (marca ? 1 : 0) + (sop ? 1 : 0), pill = { ok: { i: <CloudCheck />, t: "Todo guardado", d: e.ultimo ? `Último cambio, ${horaDe(e.ultimo)}` : "Se guarda solo" }, ing: { i: <CloudUpload />, t: "Guardando…", d: "Un momento" }, red: { i: <WifiOff />, t: e.sinAlmacen ? "Sin conexión" : "Guardado en este equipo", d: e.pendientes ? `${cambios(e.pendientes)} por enviar` : "Sin conexión" }, env: { i: <CloudUpload />, t: `Enviando ${cambios(e.pendientes)}`, d: "Volvió la conexión" }, sesion: { i: <LogIn />, t: "Tu sesión terminó", d: e.pendientes ? `${cambios(e.pendientes)} en este equipo` : "Vuelve a entrar" } }[e.red];
  const abrirHoja = () => router.push(`${RUTA_JURADO}/${t.n}/hoja`), p = t.personas[persona];
  return <>
    <div className="en-jbar">
      <div><b>{tT}</b><span className="en-suave">{tD}</span></div><div><b className="num">{hechas} de {total}</b><span className="en-suave">{t.escribeEn === "sop" ? "con asistencia marcada" : "personas calificadas"}</span></div>
      <div role="status" className={`en-pill ${e.red}`}>{pill.i}<div><b>{pill.t}</b><span>{pill.d}</span></div></div>
      <div className="en-jacc"><button type="button" className="btn btn-borde en-largo" onClick={() => setCajon("guia")}><BookOpen />Guía</button>
        {t.enlace ? <a className="btn btn-borde en-solo-ancho" href={t.enlace} target="_blank" rel="noreferrer noopener"><Video />Videollamada</a> : null}
        <MenuAcciones etiqueta="Más opciones" acciones={[{ texto: "Guía de preguntas", icono: <BookOpen />, hacer: () => setCajon("guia") }, ...(t.enlace ? [{ texto: "Videollamada", icono: <Video />, hacer: () => { window.open(t.enlace, "_blank", "noopener,noreferrer"); } }] : []), { texto: "Mis cambios", icono: <History />, hacer: () => setCajon("cambios") }, { texto: "Imprimir mi hoja", icono: <Printer />, hacer: abrirHoja }, { texto: "Mis jornadas", icono: <CalendarDays />, hacer: () => router.push(RUTA_JURADO) }]} />
        {edita ? <button type="button" className="btn btn-primario" onClick={() => { setError(""); if (faltan.length) setCajon("faltan"); else setConf("fin"); }}><Check />Terminar</button> : null}</div>
    </div>
    <main className="en-jcont">
      {error && !conf ? <Aviso clase="aviso-err" icono={<CircleAlert />} titulo={error} boton={<button type="button" className="btn-ico" aria-label="Cerrar" onClick={() => setError("")}><X /></button>} /> : null}
      {e.red === "red" ? <Aviso clase="d-alerta" icono={<WifiOff />} titulo="Sin conexión. Sigue calificando" texto={`${e.pendientes ? `${cambios(e.pendientes)} ${e.pendientes === 1 ? "está" : "están"} en este equipo y se envían solos cuando vuelva la conexión. ` : ""}No cierres esta ventana.`} /> : null}
      {e.red === "sesion" ? <Aviso clase="aviso-err" icono={<LogIn />} titulo="Vuelve a entrar para seguir guardando" texto={e.pendientes ? "Lo que falta por enviar está en este equipo y se envía cuando entres con tu cuenta." : "Tu sesión terminó."} boton={<a className="btn btn-borde" href="/admin/login" target="_blank" rel="noopener">Entrar en otra pestaña</a>} /> : null}
      {e.sinAlmacen ? <Aviso clase="d-alerta" icono={<TriangleAlert />} titulo="Este navegador no deja guardar notas en el equipo" texto="Si se cae la conexión, no cierres ni recargues esta ventana hasta que diga «Todo guardado»." /> : null}
      {e.avisos.map((x) => <Aviso key={x} clase="d-alerta" icono={<TriangleAlert />} titulo={x} boton={<button type="button" className="btn btn-borde" onClick={mesa.quitarAvisos}>Entendido</button>} />)}
      {choques.map((x) => <Aviso key={x.id} clase="d-alerta" icono={<TriangleAlert />} titulo={`${nombreEn(x.persona)}, ${NOMBRE_CAMPO[x.campo]}`} texto={`Escribiste ${textoValor(x.campo, x.llego)}, pero la casilla ya decía ${textoValor(x.campo, x.hay)}. Elige cuál queda.`} boton={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void hacer({ accion: "decidir", persona: x.persona, puesto: CAMPOS_NOTA.includes(x.campo as never) ? t.escribeEn : t.puesto, id: x.id, usar: false })}>Dejar {textoValor(x.campo, x.hay)}</button><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void hacer({ accion: "decidir", persona: x.persona, puesto: CAMPOS_NOTA.includes(x.campo as never) ? t.escribeEn : t.puesto, id: x.id, usar: true })}>Poner {textoValor(x.campo, x.llego)}</button></>} />)}
      {t.cambios.length && !cerrada ? <Aviso clase="d-alerta" icono={<TriangleAlert />} titulo="Tu hoja impresa cambió" texto={t.cambios.join(" ")} boton={<button type="button" className="btn btn-borde" onClick={abrirHoja}><Printer />Imprimir otra vez</button>} /> : null}
      {t.falta && !t.terminada ? <Aviso clase="aviso-err" icono={<WifiOff />} titulo={t.falta.nombre ? `${NOMBRE_PUESTO[t.falta.puesto]} ${t.falta.minutos === null ? "no ha entrado a su tabla" : `lleva ${t.falta.minutos} minutos sin conexión`}` : `Nadie está asignado como ${NOMBRE_PUESTO[t.falta.puesto]}`} texto="Puedes calificar en su lugar para que nadie se quede sin nota. Si está calificando en papel, no hace falta." boton={<button type="button" className="btn btn-borde" onClick={() => { setError(""); setConf("sop"); }}><UserRoundCheck />Calificar en su lugar</button>} /> : null}
      {sop && t.escribeEn !== "sop" ? <Aviso clase="aviso-info" icono={<Info />} titulo={`Calificas en lugar de ${NOMBRE_PUESTO[t.escribeEn]}`} texto="Tus notas cuentan en el total. Lo que ya había puesto se conserva." boton={cerrada ? null : <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void hacer({ accion: "devolver" })}>Devolver la tabla</button>} /> : null}
      {t.cubierto ? <Aviso clase="d-alerta" icono={<UserRoundCheck />} titulo="El Soporte está calificando en tu lugar" texto="Si ya volviste, pídele que te devuelva la tabla. Mientras tanto los dos escriben en las mismas casillas." /> : null}
      {sop && t.escribeEn === "sop" && abierta && !t.falta ? <Aviso clase="aviso-info" icono={<Info />} titulo="Tus notas no suman" texto="Sirven de respaldo. Marca quién está presente: así los jurados ven a quién no deben calificar." /> : null}
      {!abierta ? <Aviso clase="aviso-info" icono={<Info />} titulo={`La tabla se abre a las ${horaLegible(t.conexion)}`} texto="Mientras tanto puedes revisar tu lista e imprimir tu hoja." /> : null}
      {cerrada ? <Aviso clase="aviso-info" icono={<Lock />} titulo="Las notas de esta jornada están cerradas" texto="Si ves un error, avísale al equipo organizador." /> : t.terminada ? <Aviso clase="aviso-panel ok" icono={<CircleCheck />} titulo={`Terminaste tu tabla a las ${horaDe(t.terminada)}`} texto="Todo quedó guardado. Si ves un error, puedes corregirlo hasta que cierren la jornada." boton={<button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void hacer({ accion: "seguir" })}><Pencil />Seguir editando</button>} /> : null}
      {papel && edita ? <Aviso clase="aviso-info" icono={<Keyboard />} titulo={faltan.length ? `${faltan.length === 1 ? "Falta 1 persona" : `Faltan ${faltan.length} personas`} por pasar` : "Ya pasaste todas las notas"} texto={`${faltan.length ? `Turnos: ${enumerar([...new Set(faltan.map((x) => `S${x.s}`))])}.` : "Compara los totales con tu hoja y termina."} Escribe las tres notas seguidas, por ejemplo 4 5 3: el cursor avanza solo, en el mismo orden de tu hoja.`} boton={<>{faltan.length ? <button type="button" className="btn btn-borde" onClick={() => primera()}><ArrowDown />Ir a la primera</button> : null}<button type="button" className="btn btn-texto" onClick={() => setPapel(false)}>Salir</button></>} /> : null}

      <section className="caja en-jtabla" aria-label="Tabla de puntuación"><div className="tb-cab"><div><h1>Tabla de puntuación · {NOMBRE_PUESTO[t.escribeEn]}</h1><span className="en-suave">{nombre}{t.org ? ` / ${t.org}` : ""} · {enumerar(t.ciudades)} · {NOMBRE_PUBLICO[t.publico]}</span></div>{edita && !papel ? <button type="button" className="btn btn-borde" onClick={() => setPapel(true)}><Keyboard />Pasar del papel</button> : null}</div>
        {!t.personas.length ? <div className="estado"><h2 className="h-caja">Tu panel todavía no tiene personas</h2></div> : <table className={sop ? "en-hoja jur sop" : "en-hoja jur"}>
          <thead><tr><th scope="col">Nombres</th><th scope="col" className="en-op">Apellidos</th>{sop ? <th scope="col" className="en-op">Contacto</th> : null}<th scope="col" className="en-op ie">IE</th><th scope="col" className="en-op gd">Grado</th><th scope="col" className="en-op">Grupo</th><th scope="col" className="en-op ct">Cita</th>{marca ? <th scope="col" className="en-op">Presente</th> : null}{[1, 2, 3].map((q) => <th key={q} scope="col" className="c"><span className="en-largo">Pregunta {q}</span><span className="en-corto">P{q}</span></th>)}<th scope="col" className="c">Total</th>{cap ? <th scope="col" className="en-op">Disponibilidad</th> : null}<th scope="col" className="en-op">Comentarios</th></tr></thead>
          <tbody>{t.personas.map((x, i) => {
            const nuevo = !i || t.personas[i - 1]!.s !== x.s, T = t.turnos[x.s - 1]!, ya = turno?.s === x.s, no = ausente(x.id), v = nota(x.id), suma = sumaDe(v), abrir = () => { setPersona(i); setSel(null); setCajon("persona"); };
            return <Fragment key={x.id}>
              {nuevo && t.descanso && x.s > t.descanso.despues && (!i || t.personas[i - 1]!.s <= t.descanso.despues) ? <tr className="des"><td colSpan={columnas}>Descanso, {horaLegible(t.descanso.hora)} a {horaLegible(t.descanso.fin)}</td></tr> : null}
              {nuevo ? <tr className={ya ? "ba ahora" : "ba"}><td colSpan={columnas}>{x.grupo} · {horaLegible(T.hora)}{ya ? <span className="en-info">Ahora</span> : null}</td></tr> : null}
              <tr className={`${nuevo ? "nt " : ""}${ya ? "ah " : ""}${no ? "no " : ""}${x.s % 2 ? "pr" : ""}`}>
                <td className="nm"><b className="en-solo-ancho">{x.nombres}</b><button type="button" className="en-ver" aria-label={`Calificar a ${nombreDe(x)}`} onClick={abrir}>{nombreDe(x)}</button>{x.nueva ? <span className="en-nueva">Nuevo en la hoja</span> : null}</td><td className="en-op"><b>{x.apellidos}</b></td>
                {sop ? <td className="en-op ctc"><a href={`tel:${x.celular}`}>{x.celular}</a><span className="en-suave">{x.correo}</span></td> : null}<td className="en-op ie">{x.colegio}</td><td className="en-op gd">{x.grado}</td><td className="en-op en-fijo">{x.grupo}</td><td className="en-op ct en-fijo">{horaLegible(x.cita)}{ya && nuevo ? <b className="en-info">Ahora</b> : null}</td>
                {marca ? <td className="en-op">{presente(x)}</td> : null}
                {no ? <td className="c au" colSpan={4}>No asistió{notasDe(v).some(Boolean) ? <span className="en-suave">Tiene notas: {notasDe(v).map((n) => n || "–").join(", ")}</span> : null}</td> : <>{CAMPOS_NOTA.map((k, q) => casilla(x, k, q))}<td className="c to">{suma || ""}</td></>}
                {cap ? <td className="en-op">{dispo(x, "ds")}</td> : null}<td className="en-op">{comenta(x)}</td>
              </tr></Fragment>; })}</tbody></table>}</section>
      <p className="en-suave">Escala: 5 Excelente, 4 Bueno, 3 Regular, 2 Mal, 1 Muy mal.</p>
    </main>

    {cajon === "guia" ? <Cajon abierto cerrarFuera alCerrar={() => setCajon("")} etiquetaCerrar="Cerrar" titulo={<h2>Guía de preguntas</h2>}>
      <ol className="en-guia">{t.preguntas.map((q, i) => <li key={i}><b>{i + 1}</b><div>{q.texto}{q.mide ? <span className="en-suave">Mide: {q.mide}</span> : null}</div></li>)}</ol>
      <section className="en-bloque"><h3 className="lbl">Escala</h3><ul className="en-escala">{CINCO.map((n) => <li key={n}><b>{n}</b>{ESCALA[n]}</li>)}</ul><p>Ten en cuenta la fluidez, la coherencia y la relevancia de cada respuesta.</p></section>
      <section className="en-bloque"><h3 className="lbl">Quién hace qué</h3><p><b>Capitán:</b> dirige y pregunta en qué horario podrían tomar las clases.</p><p><b>Jurado 1:</b> hace las preguntas. Cada joven tiene 1 minuto para contestar.</p><p><b>Jurado 2:</b> toma el tiempo.</p><p><b>Soporte:</b> marca la asistencia y ayuda con la conexión.</p></section></Cajon> : null}
    {cajon === "cambios" ? <MisCambios n={t.n} nombre={nombreEn} valor={(x) => (x.campo === "pre" ? e.presencia[x.persona] ?? "" : nota(x.persona)[x.campo])} edita={edita} volver={(x) => poner(x.persona, x.campo, x.de)} alCerrar={() => setCajon("")} pendientes={e.pendientes} /> : null}
    {cajon === "faltan" ? <Cajon abierto cerrarFuera alCerrar={() => setCajon("")} etiquetaCerrar="Cerrar" titulo={<><h2>{faltan.length === 1 ? "Falta 1 persona" : `Faltan ${faltan.length} personas`} por completar</h2><p className="en-suave">{sop && t.escribeEn === "sop" ? "Marca si asistió cada una para terminar." : "Completa estas notas para terminar. Si alguien no se presentó, el Soporte lo marca como ausente."}</p></>} pie={<button type="button" className="btn btn-primario" onClick={() => setCajon("")}>Seguir calificando</button>}>
      <ul className="en-lista">{faltan.slice(0, 12).map((x) => { const f = notasDe(nota(x.id)).flatMap((v, i) => (v ? [] : [String(i + 1)])); return <li key={x.id}><div><b>{nombreDe(x)}</b><span className="en-suave">{x.grupo} · {sop && !e.presencia[x.id] ? "Falta la asistencia" : f.length === 3 ? "Las 3 preguntas" : `${f.length === 1 ? "Pregunta" : "Preguntas"} ${enumerar(f)}`}</span></div><button type="button" className="btn btn-borde" aria-label={`Ir a ${nombreDe(x)}`} onClick={() => { setCajon(""); window.setTimeout(() => primera(x.id), 60); }}>Ir</button></li>; })}</ul>{faltan.length > 12 ? <p className="en-suave">Y {faltan.length - 12} más.</p> : null}</Cajon> : null}
    {cajon === "persona" && p ? <Cajon abierto cerrarFuera alCerrar={() => setCajon("")} etiquetaCerrar="Cerrar" titulo={<><h2>{nombreDe(p)}</h2><p className="en-suave">{[p.grupo, p.grado, p.colegio].filter(Boolean).join(" · ")}</p></>} pie={<><b className="en-tot">{sumaDe(nota(p.id))} de 15</b>{t.personas[persona + 1] ? <button type="button" className="btn btn-primario" onClick={() => setPersona(persona + 1)}><ArrowRight />Siguiente: {t.personas[persona + 1]!.nombres.split(" ")[0]}</button> : null}</>}>
      {sop ? <p><a href={`tel:${p.celular}`}>{p.celular}</a><span className="en-suave en-blk">{p.correo}</span></p> : null}
      {marca ? <section className="en-bloque"><h3 className="lbl">Presente</h3>{presente(p, true)}</section> : null}
      {ausente(p.id) ? <div className="aviso-err"><UserRoundX /><b>No asistió. No necesita notas.</b></div> : t.preguntas.map((q, i) => { const campo = CAMPOS_NOTA[i]!; return <section key={campo} className="en-bloque"><p><b>{i + 1}.</b> {q.texto}</p><div className="en-cinco" role="group" aria-label={`Pregunta ${i + 1}, nota para ${nombreDe(p)}`}>{[1, 2, 3, 4, 5].map((n) => { const on = nota(p.id)[campo] === n; return <button key={n} type="button" aria-pressed={on} aria-label={`${n}, ${ESCALA[n]}`} disabled={!edita} onClick={() => poner(p.id, campo, on ? 0 : n)}>{n}</button>; })}</div></section>; })}
      {cap ? <label className="campo"><span className="lbl">Disponibilidad para las clases</span>{dispo(p, "input input-sm")}</label> : null}
      <label className="campo"><span className="lbl">Comentarios</span>{comenta(p, true)}</label></Cajon> : null}
    {conf === "fin" ? <Confirmacion titulo="¿Terminar tu tabla?" texto="Le avisamos al equipo que ya está completa. Si ves un error, puedes seguir editando hasta que cierren la jornada." boton="Terminar" icono={<Check />} ocupado={ocupado} error={error} alCerrar={() => { setConf(""); setError(""); }} alConfirmar={() => void hacer({ accion: "terminar" }, () => { setConf(""); setPapel(false); })} /> : null}
    {conf === "sop" && t.falta ? <Confirmacion titulo={`¿Calificar en lugar de ${NOMBRE_PUESTO[t.falta.puesto]}?`} texto="Desde ahora tus notas cuentan como las de ese puesto. Las que ya había puesto se conservan. Si vuelve, le devuelves la tabla con un botón." boton="Sí, califico yo" icono={<UserRoundCheck />} ocupado={ocupado} error={error} alCerrar={() => { setConf(""); setError(""); }} alConfirmar={() => void hacer({ accion: "sustituir", puesto: t.falta!.puesto }, () => setConf(""))} /> : null}
  </>;
}

function Aviso({ clase, icono, titulo, texto, boton }: { clase: string; icono: ReactNode; titulo: string; texto?: string; boton?: ReactNode }) {
  return <div className={`${clase} en-avi`} role="status">{icono}<div className="en-aviso"><div><b>{titulo}</b>{texto ? <p className="en-p">{texto}</p> : null}</div>{boton ? <div className="en-acciones">{boton}</div> : null}</div></div>;
}

function MisCambios({ n, nombre, valor, edita, volver, alCerrar, pendientes }: { n: number; nombre: (id: string) => string; valor: (x: MiCambio) => string | number; edita: boolean; volver: (x: MiCambio) => void; alCerrar: () => void; pendientes: number }) {
  const [lista, setLista] = useState<MiCambio[] | null>(null), [error, setError] = useState("");
  // Se vuelve a pedir cada vez que se termina de enviar algo.
  useEffect(() => { let vive = true; void pedir<{ cambios: MiCambio[] }>(`/api/jurado/${n}?que=cambios`).then((r) => { if (!vive) return; if (r.ok) { setLista(r.datos.cambios); setError(""); } else setError(r.mensaje); }); return () => { vive = false; }; }, [n, pendientes]);
  return (
    <Cajon abierto cerrarFuera alCerrar={alCerrar} etiquetaCerrar="Cerrar" titulo={<><h2>Mis cambios</h2><p className="en-suave">Cada nota queda registrada. Puedes volver a la anterior.</p></>}>
      {error ? <div className="aviso-err" role="alert"><CircleAlert /><span>{error}</span></div> : !lista ? <p className="en-suave">Cargando…</p> : !lista.length ? <p className="t-vacio">Todavía no has escrito nada.</p> : null}
      <ul className="en-lista">{lista?.map((x) => <li key={x.id}><div><b>{nombre(x.persona)}</b><span>{NOMBRE_CAMPO[x.campo].replace(/^./, (y) => y.toUpperCase())}: {x.de ? `${textoValor(x.campo, x.de)}, ahora ` : ""}{textoValor(x.campo, x.a)}</span><span className="en-suave">{horaDe(x.en)}</span></div>{edita && x.de && valor(x) !== x.de ? <button type="button" className="btn btn-borde" onClick={() => volver(x)}>{x.campo === "com" ? "Volver al anterior" : `Volver a ${textoValor(x.campo, x.de)}`}</button> : null}</li>)}</ul>
    </Cajon>
  );
}
