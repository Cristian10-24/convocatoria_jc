"use client";
// Horario y equipo de una jornada, como la hoja de siempre: un panel por columna y un turno por fila. Desde aquí se abre cada
// turno y se edita el equipo.
import { ArrowRightLeft, ChevronRight, CircleAlert, Info, LoaderCircle, Pencil, Printer, Save, TriangleAlert, UserRound, UserX, WifiOff, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PaisSlug } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { choques, conexionDe, descansoDe, finDe, tramos } from "../agenda";
import { cuando, diaBreve, diaLargo, enumerar, Enlace, ESTADO_PERSONA, horaEn, horaLegible, instanteDe, mayuscula, nombreDe, NOMBRE_PUESTO, nombrePanel, PUESTOS, type Config, type Equipo, type EstadoJornada, type EstadoPersona, type Jornada, type Principal, type Puesto } from "../config";
import { Mover, type AQuien, type Destino, type Moviendo } from "./Persona";
import { rutaFicha } from "./ruta";
import { RUTA } from "./ruta";
import { useCambio } from "./useCambio";

type JuradoVista = { id: string; nombre: string; org: string };
export type PanelVista = {
  enlace: string; sustituye: Principal | null; /** Puestos sin conexión y desde cuándo. */ sinSenal: Partial<Record<Puesto, string>>; equipo: Record<Puesto, JuradoVista[]>;
  turnos: { grupo: string; lugar: string; personas: { p: AQuien; grado: string; colegio: string; estado: EstadoPersona; /** Se puede mover o quitar. */ sale: boolean }[] }[];
};
type Props = {
  jornada: { n: number; codigo: string; pais: PaisSlug; dia: string; horario: "m" | "t"; hora: string; estado: EstadoJornada }; config: Config; ahora: number; paneles: PanelVista[]; jurados: JuradoVista[]; organiza: boolean; revision: number; destinos: Destino[];
};
const nombres = (l: JuradoVista[]) => enumerar(l.map((x) => x.nombre));

export default function Horario(p: Props) {
  const { jornada: j, config: c, paneles, organiza } = p, T = tramos(c, j.hora), des = descansoDe(c, j.hora), [turno, setTurno] = useState<{ p: number; s: number } | null>(null), [equipo, setEquipo] = useState<number | null>(null), [mueve, setMueve] = useState<{ quien: Moviendo; vuelve: { p: number; s: number } } | null>(null);
  const franja = (hora: string, texto: string) => <tr key={hora + texto} className="fr"><th scope="row">{horaLegible(hora)}</th><td colSpan={paneles.length}>{texto}</td></tr>;
  return <>
    <section className="caja tb-caja" aria-label="Horario y equipo"><table className="en-hor">
      <thead><tr><th scope="col">Hora</th>{paneles.map((x, i) => <th key={i} scope="col"><div><span>{nombrePanel(i)}</span>{organiza ? <span className="en-ico"><Link className="btn-ico" href={`${RUTA}/${j.n}/hojas?que=pan&panel=${i}`} aria-label={`Imprimir las hojas del ${nombrePanel(i)}`} title="Imprimir sus hojas"><Printer /></Link>{j.estado !== "cer" ? <button type="button" className="btn-ico" aria-label={`Editar el equipo del ${nombrePanel(i)}`} title="Editar el equipo" onClick={() => setEquipo(i)}><Pencil /></button> : null}</span> : null}</div>
        {x.enlace ? <a href={x.enlace} target="_blank" rel="noreferrer noopener">{x.enlace.replace(/^https:\/\//, "")}</a> : <span className="en-ama">Sin enlace</span>}</th>)}</tr></thead>
      <tbody>
        {PUESTOS.map((k) => <tr key={k} className="eq"><th scope="row">{NOMBRE_PUESTO[k]}</th>{paneles.map((x, i) => <td key={i}><span className="en-ver en-suave">{nombrePanel(i)}</span>{x.equipo[k].length ? <>{nombres(x.equipo[k])}<span className="en-suave">{[...new Set(x.equipo[k].map((y) => y.org).filter(Boolean))].join(" y ")}</span></> : <span className="en-falta"><TriangleAlert />Sin asignar</span>}
          {x.sinSenal[k] ? <span className="en-b3 ama"><WifiOff />{x.sinSenal[k]}</span> : null}{x.sustituye === k ? <span className="en-suave">Lo cubre el Soporte</span> : null}</td>)}</tr>)}
        {franja(conexionDe(c, j.hora), "Alineación del equipo")}
        {T.flatMap((t) => {
          const ahora = p.ahora >= instanteDe(j.dia, t.hora) && p.ahora < instanteDe(j.dia, t.fin);
          return [<tr key={t.s} className={ahora ? "tu ahora" : "tu"}><th scope="row">{horaLegible(t.hora)}{ahora ? <span>Ahora</span> : null}</th>{paneles.map((x, i) => { const g = x.turnos[t.s - 1]!, n = g.personas.length; return <td key={i}>{n ? <button type="button" className="en-turno" aria-label={`${g.grupo}, ${nombrePanel(i)}, ${horaLegible(t.hora)}, ${n} de ${c.por} personas`} onClick={() => setTurno({ p: i, s: t.s })}><span className="en-ver en-suave">{nombrePanel(i)}</span><b>{g.grupo}</b><span>{g.lugar}</span> <span className={n < c.por ? "en-cupo ama" : "en-cupo"}>· {n} de {c.por}</span></button> : <div className="en-hueco en-solo-ancho">Libre</div>}</td>; })}</tr>,
            ...(des && t.s === c.des ? [franja(des.hora, "Descanso")] : [])];
        })}
        {franja(finDe(c, j.hora), "Revisar que todas las notas quedaron en la tabla")}
      </tbody></table></section>
    {turno ? <VerTurno {...p} donde={turno} hora={T[turno.s - 1]!.hora} alCerrar={() => setTurno(null)} mover={(quien) => { setMueve({ quien, vuelve: turno }); setTurno(null); }} /> : null}
    {mueve ? <Mover quien={mueve.quien} destinos={p.destinos} cupo={c.por} revision={p.revision} alCerrar={() => { setTurno(mueve.vuelve); setMueve(null); }} /> : null}
    {equipo !== null ? <EditarEquipo {...p} i={equipo} alCerrar={() => setEquipo(null)} /> : null}
  </>;
}

function VerTurno({ jornada: j, config: c, paneles, organiza, revision, donde, hora, alCerrar, mover }: Props & { donde: { p: number; s: number }; hora: string; alCerrar: () => void; mover: (q: Moviendo) => void }) {
  const router = useRouter(), panel = paneles[donde.p]!, g = panel.turnos[donde.s - 1]!, libres = c.por - g.personas.length, alla = horaEn(j.dia, hora, j.pais), [quita, setQuita] = useState<AQuien | null>(null), { ocupado, error, setError, guardar } = useCambio();
  return <>
    <Cajon abierto cerrarFuera alCerrar={alCerrar} etiquetaCerrar="Cerrar" titulo={<><h2>Turno {g.grupo}</h2><p className="en-suave">{mayuscula(diaLargo(j.dia))}, {horaLegible(hora)} · {nombrePanel(donde.p)}</p></>}>
      <div className="en-bloque"><p>{j.codigo}{g.lugar ? ` · ${g.lugar}` : ""} · {g.personas.length} de {c.por} personas</p>{alla ? <p className="en-suave">En su país son las {alla}.</p> : null}{panel.enlace ? <p><a href={panel.enlace} target="_blank" rel="noreferrer noopener">{panel.enlace.replace(/^https:\/\//, "")}</a></p> : null}</div>
      <section><h3 className="lbl">Personas</h3><ul className="en-lista">{g.personas.map(({ p: x, grado, colegio, estado, sale }) => { const nombre = nombreDe(x), ficha = () => router.push(rutaFicha(x.id)); return (
        <li key={x.id}><div><b>{nombre}</b><span className="en-suave">{[grado, colegio].filter(Boolean).join(" · ")}</span><span className="en-suave">{x.ciudad}</span></div>{estado !== "pen" ? <span className={ESTADO_PERSONA[estado].clase}>{ESTADO_PERSONA[estado].nombre}</span> : null}
          {sale ? <MenuAcciones etiqueta={`Más acciones de ${nombre}`} acciones={[{ texto: "Mover a otro turno", icono: <ArrowRightLeft />, hacer: () => mover({ p: x, de: { n: j.n, p: donde.p, s: donde.s, falto: false, texto: `${g.grupo}, ${diaBreve(j.dia)}, ${horaLegible(hora)}` } }) }, { texto: "Ver la ficha", icono: <UserRound />, hacer: ficha }, { texto: "Quitar del turno", icono: <UserX />, peligro: true, hacer: () => { setError(""); setQuita(x); } }]} />
            : <button type="button" className="btn-ico" aria-label={`Ver la ficha de ${nombre}`} title="Ver la ficha" onClick={ficha}><ChevronRight /></button>}</li>); })}</ul>
        {libres > 0 && j.estado === "prog" ? <p className="en-suave">{libres === 1 ? "Queda un lugar libre" : `Quedan ${libres} lugares libres`}.{organiza ? " Se llenan desde Sin turno." : ""}</p> : null}</section>
      <section><h3 className="lbl">Equipo del panel</h3><dl className="en-eq">{PUESTOS.map((k) => <div key={k}><dt>{NOMBRE_PUESTO[k]}</dt><dd>{nombres(panel.equipo[k]) || "Sin asignar"}</dd></div>)}</dl></section>
    </Cajon>
    {quita ? <Confirmacion titulo={`¿Quitar a ${nombreDe(quita)} del turno?`} texto="Queda sin turno hasta que le des otro." boton="Quitar del turno" icono={<UserX />} peligro ocupado={ocupado} error={error} alCerrar={() => setQuita(null)} alConfirmar={() => void guardar({ accion: "quitar", revision, id: quita.id, n: j.n }, () => setQuita(null))} /> : null}
  </>;
}

function EditarEquipo({ jornada: j, paneles, jurados, revision, i, alCerrar }: Props & { i: number; alCerrar: () => void }) {
  const ids = (x: PanelVista) => Object.fromEntries(PUESTOS.map((k) => [k, x.equipo[k].map((y) => y.id)])) as Equipo, [q, setQ] = useState(() => ids(paneles[i]!)), [enlace, setEnlace] = useState(paneles[i]!.enlace), { ocupado, error, setError, guardar } = useCambio();
  const de = new Map([...paneles.flatMap((x) => PUESTOS.flatMap((k) => x.equipo[k])), ...jurados].map((x) => [x.id, x])), usados = new Set(PUESTOS.flatMap((k) => q[k])), pon = (k: Puesto, l: string[]) => { setQ({ ...q, [k]: l }); setError(""); };
  const mal = choques({ paneles: paneles.map((x) => ({ equipo: ids(x) })) } as unknown as Jornada, i, q, (u) => de.get(u)?.nombre ?? "Un jurado"), url = Enlace.safeParse(enlace), falla = [...mal, ...(url.success ? [] : [url.error.issues[0]!.message])];
  return (
    <Cajon abierto alCerrar={alCerrar} etiquetaCerrar="Cerrar sin guardar" titulo={<><h2>Equipo del {nombrePanel(i)}</h2><p className="en-suave">{j.codigo} · {cuando(j)}</p></>}
      pie={<><div className="en-pie" aria-live="polite">{falla.length || error ? <div className="aviso-err" role="alert"><CircleAlert /><div>{(falla.length ? falla : [error]).map((t) => <p key={t}>{t}</p>)}</div></div> : null}</div><button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={falla.length > 0 || ocupado} onClick={() => void guardar({ accion: "equipo", revision, n: j.n, p: i, equipo: q, enlace: url.data ?? "" }, alCerrar)}>{ocupado ? <LoaderCircle className="giro" /> : <Save />}Guardar equipo</button></>}>
      {j.estado === "cur" ? <div className="aviso-info"><Info /><span>La jornada está en curso. El cambio vale desde ahora y las notas ya puestas se conservan.</span></div> : null}
      {PUESTOS.map((k) => <section key={k} className="en-bloque"><h3 className="lbl">{NOMBRE_PUESTO[k]} {q[k].length ? null : <span className="chip c-alerta">Sin asignar</span>}</h3>
        {q[k].map((u) => { const x = de.get(u); return <div key={u} className="en-elegido"><div><b>{x?.nombre ?? "Usuario retirado"}</b><span className="en-suave">{x?.org}</span></div><button type="button" className="btn-ico" aria-label={`Quitar a ${x?.nombre ?? "esta persona"}`} title="Quitar" onClick={() => pon(k, q[k].filter((y) => y !== u))}><X /></button></div>; })}
        {q[k].length < 2 ? <select className="input input-sm" aria-label={`Agregar en ${NOMBRE_PUESTO[k]}`} value="" onChange={(e) => { if (e.target.value) pon(k, [...q[k], e.target.value]); }}><option value="">{q[k].length ? "Agregar otra persona" : "Elegir persona"}</option>{jurados.filter((x) => !usados.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.org ? ` · ${x.org}` : ""}</option>)}</select> : null}</section>)}
      {!jurados.length ? <p className="ayuda">Todavía no hay jurados. Se crean en Usuarios, con el rol Jurado.</p> : null}
      <label className="campo"><span className="lbl">Enlace de la videollamada</span><input className="input input-sm" type="text" inputMode="url" maxLength={500} value={enlace} onChange={(e) => { setEnlace(e.target.value); setError(""); }} /></label>
    </Cajon>
  );
}
