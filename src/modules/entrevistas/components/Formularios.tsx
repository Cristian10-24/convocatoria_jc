"use client";
// Botones y formularios de las jornadas: crear, editar, confirmar la propuesta, llenar turnos, cerrar notas y configurar.
import { CalendarSync, Check, CircleAlert, Info, LoaderCircle, Lock, LockOpen, Pencil, Plus, Save, Trash2, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import { capacidad, finDe } from "../agenda";
import { Config, cuantas, diaBreve, diaLargo, horaLegible, mayuscula, NOMBRE_PUBLICO, type Horario, type Jornada, type Publico } from "../config";
import { avisar, cambiar } from "./peticiones";
import { RUTA } from "./ruta";
import { useCambio } from "./useCambio";

const Error = ({ texto }: { texto: string }) => (texto ? <div className="aviso-err" role="alert"><CircleAlert /><span>{texto}</span></div> : null);
const Girar = ({ ocupado, children }: { ocupado: boolean; children: ReactNode }) => (ocupado ? <LoaderCircle className="giro" /> : children);

export function ConfirmarPropuesta({ revision, huella, jornadas, puestos, sin }: { revision: number; huella: string; jornadas: number; puestos: number; sin: number }) {
  const router = useRouter(), [abierto, setAbierto] = useState(false), [ocupado, setOcupado] = useState(false), [error, setError] = useState("");
  async function confirmar() {
    setOcupado(true); setError("");
    const r = await cambiar({ accion: "proponer", revision, huella });
    if (!r.ok) { setOcupado(false); return setError(r.mensaje); }
    avisar(r.datos.aviso);
    router.push(RUTA);
    router.refresh();
  }
  return <>
    <button type="button" className="btn btn-primario" disabled={!puestos} onClick={() => setAbierto(true)}><Check />Crear jornadas</button>
    {abierto ? <Confirmacion titulo={`¿Crear ${cuantas(jornadas, "jornada", "jornadas")} con ${cuantas(puestos, "persona", "personas")}?`} texto={`Después puedes cambiar ciudades, paneles y turnos.${sin ? ` ${cuantas(sin, "persona sigue", "personas siguen")} sin turno.` : ""} Todavía no se envía ningún correo.`} boton="Crear jornadas" icono={<Save />} ocupado={ocupado} error={error} alCerrar={() => { setAbierto(false); if (error) router.refresh(); }} alConfirmar={() => void confirmar()} /> : null}
  </>;
}

export function LlenarTurnos({ revision }: { revision: number }) {
  const { ocupado, error, guardar } = useCambio();
  return <><button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void guardar({ accion: "llenar", revision }, () => {})}><Girar ocupado={ocupado}><CalendarSync /></Girar>Llenar turnos libres</button><Error texto={error} /></>;
}

export function CerrarNotas({ n, codigo, revision, cerrada, incompletas, revisar }: { n: number; codigo: string; revision: number; cerrada: boolean; incompletas: number; revisar: number }) {
  const [abierto, setAbierto] = useState(false), { ocupado, error, guardar } = useCambio(), cerrar = () => setAbierto(false);
  return <>
    <button type="button" className={cerrada ? "btn btn-borde" : "btn btn-primario"} onClick={() => setAbierto(true)}>{cerrada ? <LockOpen /> : <Lock />}{cerrada ? "Abrir notas" : "Cerrar notas"}</button>
    {!abierto ? null : cerrada ? <Confirmacion titulo={`¿Abrir otra vez las notas de ${codigo}?`} texto="Los jurados podrán corregir su tabla. El historial guarda la nota de antes y la nueva." boton="Abrir notas" icono={<LockOpen />} ocupado={ocupado} error={error} alCerrar={cerrar} alConfirmar={() => void guardar({ accion: "abrir", revision, n }, cerrar)} />
      : <Confirmacion titulo={`¿Cerrar las notas de ${codigo}?`} texto={`${incompletas ? `${cuantas(incompletas, "persona tiene", "personas tienen")} notas incompletas o por revisar y ${incompletas === 1 ? "queda señalada" : "quedan señaladas"}. ` : "Todas las notas están completas. "}${revisar ? `Hay ${cuantas(revisar, "nota que llegó", "notas que llegaron")} después y falta revisar. ` : ""}Los jurados ya no podrán cambiarlas. Puedes abrirlas otra vez cuando lo necesites.`} boton={incompletas || revisar ? "Cerrar de todos modos" : "Cerrar notas"} icono={<Lock />} ocupado={ocupado} error={error} alCerrar={cerrar} alConfirmar={() => void guardar({ accion: "cerrar", revision, n }, cerrar)} />}
  </>;
}

// ---------- Crear o editar una jornada ----------

export type DatosJornadas = {
  revision: number; config: Config; paises: PaisSlug[]; lugares: { id: string; pais: PaisSlug; nombre: string }[]; /** Días en que todavía se puede crear. */ dias: string[];
  /** Jornadas que ya ocupan un horario: «2027-02-25m». */ ocupados: Record<string, string>; /** Personas sin turno por ciudad y estudios: «col|bogota|bac». */ espera: Record<string, number>;
};
type Editando = Pick<Jornada, "n" | "codigo" | "pais" | "ciudades" | "publico" | "horario" | "hora" | "dia"> & { paneles: number; /** No se puede bajar de aquí. */ minimo: number; eliminable: boolean; personas: number };
type Clase = "btn btn-primario" | "btn btn-borde" | "en-libre";
export function CrearJornada({ datos, dia, horario, clase = "btn btn-primario", etiqueta, children }: { datos: DatosJornadas; dia?: string; horario?: Horario; clase?: Clase; etiqueta?: string; children?: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  return <><button type="button" className={clase} aria-label={etiqueta} onClick={() => setAbierto(true)}>{children ?? <><Plus />Crear jornada</>}</button>{abierto ? <FormJornada datos={datos} dia={dia} horario={horario} alCerrar={() => setAbierto(false)} /> : null}</>;
}
export function EditarJornada({ datos, jornada }: { datos: DatosJornadas; jornada: Editando }) {
  const [abierto, setAbierto] = useState(false);
  return <><button type="button" className="btn btn-borde" onClick={() => setAbierto(true)}><Pencil />Editar jornada</button>{abierto ? <FormJornada datos={datos} editando={jornada} alCerrar={() => setAbierto(false)} /> : null}</>;
}
function FormJornada({ datos: d, dia, horario, editando: e, alCerrar }: { datos: DatosJornadas; dia?: string; horario?: Horario; editando?: Editando; alCerrar: () => void }) {
  const router = useRouter(), libre = d.dias.find((x) => !d.ocupados[`${x}m`] || !d.ocupados[`${x}t`]) ?? d.dias[0] ?? "", c = d.config, { ocupado, error, setError, guardar } = useCambio(), [borra, setBorra] = useState(false);
  const [k, setK] = useState(() => { const dd = dia ?? libre, h = horario ?? (d.ocupados[`${dd}m`] ? "t" : "m"); return e ? { pais: e.pais, dia: e.dia, horario: e.horario, ciudades: e.ciudades, publico: e.publico, paneles: e.paneles } : { pais: d.paises[0]!, dia: dd, horario: h as Horario, ciudades: [] as string[], publico: (h === "m" ? "bac" : "col") as Publico, paneles: c.pan }; });
  const pon = (x: Partial<typeof k>) => { setK({ ...k, ...x }); setError(""); }, otra = e ? "" : (d.ocupados[`${k.dia}${k.horario}`] ?? ""), desde = e ? e.hora : k.horario === "m" ? c.m : c.t;
  const falla = !k.dia ? "No quedan días. Agrégalos en Configuración." : otra ? `Ese día ya está ${otra} en la ${k.horario === "m" ? "mañana" : "tarde"}. Elige otro día u otro horario.` : !k.ciudades.length ? "Elige al menos una ciudad." : "";
  const espera = k.ciudades.reduce((n, l) => n + (k.publico === "col" ? 0 : (d.espera[`${l}|bac`] ?? 0)) + (k.publico === "bac" ? 0 : (d.espera[`${l}|col`] ?? 0)), 0), cabe = capacidad(c, k.paneles);
  const raro = k.horario === "m" ? (k.publico === "bac" ? "" : "En la mañana los de colegio suelen estar en clase.") : k.publico === "col" ? "" : "Los egresados van en la mañana. Puedes dejarla así si lo necesitas.";
  const enviar = () => void guardar(e ? { accion: "editar", revision: d.revision, n: e.n, ciudades: k.ciudades, publico: k.publico, paneles: k.paneles } : { accion: "crear", revision: d.revision, ...k }, (n) => { alCerrar(); if (n) router.push(`${RUTA}/${n}`); });
  return <>
    <Cajon abierto alCerrar={alCerrar} etiquetaCerrar="Cerrar sin guardar" titulo={<><h2>{e ? `Editar ${e.codigo}` : "Crear jornada"}</h2><p className="en-suave">{e ? `${mayuscula(diaLargo(e.dia))}, ` : ""}{horaLegible(desde)} a {horaLegible(finDe(c, desde))}</p></>}
      pie={<><div className="en-pie" aria-live="polite"><Error texto={falla || (borra ? "" : error)} /></div>{e?.eliminable ? <button type="button" className="btn btn-texto en-rojo" onClick={() => { setError(""); setBorra(true); }}><Trash2 />Eliminar jornada</button> : null}<button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={Boolean(falla) || ocupado} onClick={enviar}><Girar ocupado={ocupado}><Save /></Girar>{e ? "Guardar" : "Crear jornada"}</button></>}>
      {e ? null : <>
        {d.paises.length > 1 ? <label className="campo"><span className="lbl">País</span><select className="input input-sm" value={k.pais} onChange={(x) => pon({ pais: x.target.value as PaisSlug, ciudades: [] })}>{d.paises.map((p) => <option key={p} value={p}>{NOMBRE_PAIS[p]}</option>)}</select></label> : null}
        <div className="en-dos"><label className="campo"><span className="lbl">Día</span><select className="input input-sm" value={k.dia} onChange={(x) => pon({ dia: x.target.value })}>{d.dias.map((x) => <option key={x} value={x}>{mayuscula(diaLargo(x))}</option>)}</select></label>
          <label className="campo"><span className="lbl">Horario</span><select className="input input-sm" value={k.horario} onChange={(x) => { const h = x.target.value as Horario; pon({ horario: h, publico: k.publico === "mix" ? "mix" : h === "m" ? "bac" : "col" }); }}><option value="m">Mañana</option><option value="t">Tarde</option></select></label></div>
      </>}
      <section className="en-bloque"><h3 className="lbl">Ciudades</h3><div className="en-fichas" role="group" aria-label="Ciudades">{d.lugares.filter((l) => l.pais === k.pais).map((l) => { const si = k.ciudades.includes(l.id); return <button key={l.id} type="button" aria-pressed={si} onClick={() => pon({ ciudades: si ? k.ciudades.filter((x) => x !== l.id) : [...k.ciudades, l.id] })}>{l.nombre}</button>; })}</div></section>
      <label className="campo"><span className="lbl">Quiénes</span><select className="input input-sm" value={k.publico} onChange={(x) => pon({ publico: x.target.value as Publico })}><option value="bac">{NOMBRE_PUBLICO.bac}</option><option value="col">{NOMBRE_PUBLICO.col}</option><option value="mix">Mixta: egresados y de colegio</option></select></label>
      <label className="campo"><span className="lbl">Paneles</span><select className="input input-sm" value={k.paneles} onChange={(x) => pon({ paneles: Number(x.target.value) })}>{Array.from({ length: Math.max(c.pan, k.paneles) }, (_, i) => i + 1).filter((v) => v >= (e?.minimo ?? 1)).map((v) => <option key={v} value={v}>{cuantas(v, "panel", "paneles")}, {cuantas(capacidad(c, v), "persona", "personas")}</option>)}</select></label>
      {e && e.minimo > 1 ? <p className="ayuda">Para quitar un panel con personas, primero muévelas.</p> : null}
      {raro ? <div className="d-alerta"><TriangleAlert /><span>{raro}</span></div> : null}
      {!e && !falla ? <div className="aviso-info"><Info /><span>{espera ? `${cuantas(espera, "persona espera", "personas esperan")} turno aquí. ${espera > cabe ? `Entran ${cabe}.` : "Entran todas."}` : "Nadie espera turno aquí. La jornada queda vacía y puedes mover personas."}</span></div> : null}
    </Cajon>
    {borra && e ? <Confirmacion titulo={`¿Eliminar ${e.codigo}?`} texto={e.personas ? `${cuantas(e.personas, "persona queda", "personas quedan")} sin turno hasta que les des otro. También se borran sus equipos y enlaces.` : "También se borran sus equipos y enlaces."} boton="Eliminar jornada" icono={<Trash2 />} peligro ocupado={ocupado} error={error} alCerrar={() => setBorra(false)} alConfirmar={() => void guardar({ accion: "eliminar", revision: d.revision, n: e.n }, () => router.push(RUTA))} /> : null}
  </>;
}

// ---------- Configuración y jurados ----------

type PropsConfig = { config: Config; revision: number; dias: string[]; /** Días con jornadas. */ usados: string[]; /** Ya hay notas. */ calificada: boolean };
export function EditarConfig(p: PropsConfig) {
  const [abierto, setAbierto] = useState(false);
  return <><button type="button" className="btn btn-primario" onClick={() => setAbierto(true)}><Pencil />Editar configuración</button>{abierto ? <FormConfig {...p} alCerrar={() => setAbierto(false)} /> : null}</>;
}
const mas = (l: number[], v: number) => [...new Set([...l, v])].sort((a, b) => a - b);
function FormConfig({ config, revision, dias, usados, calificada, alCerrar }: PropsConfig & { alCerrar: () => void }) {
  const [c, setC] = useState(config), { ocupado, error, setError, guardar } = useCambio(), pon = (x: Partial<Config>) => { setC({ ...c, ...x }); setError(""); };
  const revisado = Config.safeParse(c), falla = revisado.success ? "" : revisado.error.issues[0]!.message, fijo = usados.length > 0, todos = [...new Set([...dias, ...config.dias])].sort();
  const hora = (k: "m" | "t", n: string) => <label className="campo"><span className="lbl">{n}</span><input type="time" step={300} className="input input-sm" value={c[k]} onChange={(e) => pon({ [k]: e.target.value })} /></label>;
  const num = (k: "tur" | "dur" | "por" | "pan" | "des" | "dmi" | "ali" | "cit", n: string, l: number[], texto: (v: number) => string = String, quieto = fijo) => <label className="campo"><span className="lbl">{n}</span><select className="input input-sm" value={c[k]} disabled={quieto} onChange={(e) => pon({ [k]: Number(e.target.value) })}>{mas(l, config[k]).map((v) => <option key={v} value={v}>{texto(v)}</option>)}</select></label>, min = (v: number) => `${v} minutos`;
  return (
    <Cajon abierto alCerrar={alCerrar} etiquetaCerrar="Cerrar sin guardar" titulo={<><h2>Editar configuración</h2><p className="en-suave">Vale para los cuatro países. Hora de Bogotá.</p></>}
      pie={<><div className="en-pie" aria-live="polite"><Error texto={falla || error} /></div><button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={!revisado.success || ocupado} onClick={() => { if (revisado.success) void guardar({ accion: "configurar", revision, config: revisado.data }, alCerrar); }}><Girar ocupado={ocupado}><Save /></Girar>Guardar</button></>}>
      <section className="en-bloque"><h3 className="lbl">Días</h3>{todos.length ? <div role="group" aria-label="Días con entrevistas" className="en-dias-t">{todos.map((d) => <button key={d} type="button" aria-pressed={c.dias.includes(d)} disabled={usados.includes(d)} onClick={() => pon({ dias: c.dias.includes(d) ? c.dias.filter((x) => x !== d) : [...c.dias, d].sort() })}>{diaBreve(d)}</button>)}</div> : <p className="en-suave">Primero ponle fechas a la fase de entrevistas en Convocatoria, Fases.</p>}{fijo ? <p className="ayuda">Los días con jornadas no se pueden quitar.</p> : null}</section>
      <div className="en-dos">{hora("m", "Primer turno de la mañana")}{hora("t", "Primer turno de la tarde")}</div>
      {fijo ? <p className="ayuda">Si cambias la hora, también cambia en las jornadas que no han empezado y en sus hojas.</p> : null}
      <div className="en-dos">{num("tur", "Turnos por panel", [8, 9, 10, 11, 12])}{num("dur", "Duración", [15, 20, 25, 30], min)}</div>
      <div className="en-dos">{num("por", "Personas por turno", [2, 3, 4, 5])}{num("pan", "Paneles por jornada", [1, 2, 3, 4], String, false)}</div>
      <div className="en-dos">{num("des", "Descanso", [3, 4, 5, 6], (v) => `Después del S${v}`)}{num("dmi", "Dura", [0, 10, 15, 20, 30], min)}</div>
      {fijo ? <p className="ayuda">Los turnos, la duración, el descanso y las personas por turno no cambian cuando ya hay jornadas.</p> : null}
      <div className="en-dos">{num("ali", "Conexión del equipo", [0, 10, 15, 20, 30], (v) => `${v} minutos antes`, false)}{num("cit", "Cita de cada persona", [0, 5, 10, 15], (v) => `${v} minutos antes`, false)}</div>
      <section className="en-bloque"><h3 className="lbl">Preguntas</h3>{calificada ? <p className="ayuda">No cambian después de la primera nota: todas las personas responden lo mismo.</p> : null}
        {c.preguntas.map((q, i) => { const cambia = (x: Partial<typeof q>) => pon({ preguntas: c.preguntas.map((y, z) => (z === i ? { ...y, ...x } : y)) }); return <div key={i} className="en-bloque"><label className="campo"><span className="lbl">Pregunta {i + 1}</span><textarea className="input en-area" rows={3} maxLength={300} disabled={calificada} value={q.texto} onChange={(e) => cambia({ texto: e.target.value })} /></label><label className="campo"><span className="lbl">Qué mide</span><input className="input input-sm" maxLength={120} disabled={calificada} value={q.mide} onChange={(e) => cambia({ mide: e.target.value })} /></label></div>; })}</section>
    </Cajon>
  );
}

export function EditarJurado({ id, nombre, org, tel, revision }: { id: string; nombre: string; org: string; tel: string; revision: number }) {
  const [abierto, setAbierto] = useState(false), [d, setD] = useState({ org, tel }), { ocupado, error, guardar } = useCambio(), cerrar = () => setAbierto(false);
  return <>
    <button type="button" className="btn-ico" aria-label={`Editar a ${nombre}`} title="Editar" onClick={() => { setD({ org, tel }); setAbierto(true); }}><Pencil /></button>
    {abierto ? <Cajon abierto alCerrar={cerrar} etiquetaCerrar="Cerrar sin guardar" titulo={<><h2>{nombre}</h2><p className="en-suave">El nombre y el correo se cambian en Usuarios.</p></>} pie={<><div className="en-pie"><Error texto={error} /></div><button type="button" className="btn btn-borde" onClick={cerrar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void guardar({ accion: "jurado", revision, id, ...d }, cerrar)}><Girar ocupado={ocupado}><Save /></Girar>Guardar</button></>}>
      <label className="campo"><span className="lbl">Organización</span><input className="input input-sm" maxLength={80} value={d.org} onChange={(e) => setD({ ...d, org: e.target.value })} /></label>
      <label className="campo"><span className="lbl">Celular</span><input className="input input-sm" type="tel" maxLength={30} value={d.tel} onChange={(e) => setD({ ...d, tel: e.target.value })} /></label>
    </Cajon> : null}
  </>;
}
