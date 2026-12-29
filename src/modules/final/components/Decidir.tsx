"use client";
// Cupos, detalle de una persona, empates, mínimos sin cumplir, y confirmar o reabrir una ciudad.
import { Check, ChevronRight, CircleAlert, LoaderCircle, Lock, LockOpen, Pencil, Plus, Trash2, TriangleAlert, UserCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { PaisSlug } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { cifra, cuantas, Cupos, errorCupos, METAS, MIN_MOTIVO, NOMBRE_META, RUTA, type Meta } from "../config";
import type { PersonaVista } from "../service";
import { aNumero, useCambio, verPersona } from "./peticiones";
import { Fallo, Motivo, Numero, Opcion, Pie } from "./Piezas";

// ---------- Cupos ----------

/** `hay`: personas de cada grupo que pueden recibir un cupo. null: todavía no se sabe. */
export type CiudadCupos = { id: string; nombre: string; cupos: Cupos | null; personas: number | null; hay: Record<Meta, number> | null };
const CERO: Cupos = { q: 0, muj: 0, nb: 0, col: 0, bac: 0 };
export function AgregarCiudad({ revision, ciudades }: { revision: number; ciudades: CiudadCupos[] }) {
  const [abre, setAbre] = useState(false);
  return ciudades.length ? <><button type="button" className="btn btn-borde fn-solo-ancho" onClick={() => setAbre(true)}><Plus />Agregar ciudad</button>{abre ? <FormCupos revision={revision} ciudades={ciudades} cerrar={() => setAbre(false)} /> : null}</> : null;
}
export function EditarCupos({ revision, ciudad }: { revision: number; ciudad: CiudadCupos }) {
  const [abre, setAbre] = useState(false);
  return <><button type="button" className="btn-ico fn-solo-ancho" aria-label={`Editar cupos y mínimos de ${ciudad.nombre}`} title="Editar cupos y mínimos" onClick={() => setAbre(true)}><Pencil /></button>{abre ? <FormCupos revision={revision} ciudades={[ciudad]} cerrar={() => setAbre(false)} /> : null}</>;
}
export function QuitarCupos({ revision, ciudad }: { revision: number; ciudad: CiudadCupos }) {
  const [abre, setAbre] = useState(false), { ocupado, error, guardar } = useCambio();
  return <><MenuAcciones etiqueta={`Más acciones de ${ciudad.nombre}`} acciones={[{ texto: "Quitar los cupos", icono: <Trash2 />, peligro: true, hacer: () => setAbre(true) }]} />
    {abre ? <Confirmacion titulo={`¿Quitar los cupos de ${ciudad.nombre}?`} texto={`${ciudad.personas ? `${ciudad.personas === 1 ? "Su persona queda" : `Sus ${cifra(ciudad.personas)} personas quedan`} sin cupo hasta que los vuelvas a escribir.` : "La ciudad queda sin cupos."} La ciudad sigue en «Ciudades».`} boton="Quitar los cupos" icono={<Trash2 />} peligro ocupado={ocupado} error={error} alCerrar={() => setAbre(false)} alConfirmar={() => void guardar({ accion: "quitarCupos", revision, lugar: ciudad.id }, () => setAbre(false))} /> : null}</>;
}
function FormCupos({ revision, ciudades, cerrar }: { revision: number; ciudades: CiudadCupos[]; cerrar: () => void }) {
  const una = ciudades.length === 1 && ciudades[0]!.cupos ? ciudades[0]! : null, [id, setId] = useState(una?.id ?? ""), z = ciudades.find((c) => c.id === id), { ocupado, error, setError, guardar } = useCambio();
  const [t, setT] = useState(() => Object.fromEntries(Object.entries(una?.cupos ?? CERO).map(([k, v]) => [k, una ? String(v) : ""])) as Record<keyof Cupos, string>), n = (k: keyof Cupos) => aNumero(t[k]) || 0;
  const valor: Cupos = { q: n("q"), muj: n("muj"), nb: n("nb"), col: n("col"), bac: n("bac") }, mal = valor.q ? errorCupos(valor) : "", faltan = z?.hay ? METAS.filter((k) => z.hay![k] < valor[k]) : [];
  function enviar() {
    if (!z) return setError("Elige la ciudad.");
    const x = Cupos.safeParse(valor);
    if (!x.success) return setError(x.error.issues[0]!.message);
    void guardar({ accion: "cupos", revision, lugar: z.id, valor: x.data }, cerrar);
  }
  return (
    <Cajon abierto alCerrar={cerrar} titulo={<><h2>{una ? `Cupos de ${una.nombre}` : "Agregar ciudad"}</h2>{z?.personas != null ? <p className="fn-suave">{cuantas(z.personas, "persona puede", "personas pueden")} recibir un cupo</p> : null}</>} etiquetaCerrar="Cerrar sin guardar" pie={<Pie cancelar={cerrar} guardar={enviar} ocupado={ocupado} bloqueado={Boolean(mal)} texto={una ? "Guardar cupos" : "Agregar ciudad"} />}>
      {una ? null : <label className="campo"><span className="lbl">Ciudad</span><select className="input input-sm" value={id} onChange={(e) => setId(e.target.value)}><option value="">Elige una ciudad</option>{ciudades.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.personas ? ` (${cuantas(c.personas, "persona", "personas")})` : ""}</option>)}</select><span className="ayuda">Las ciudades se crean en Convocatoria, Ciudades.</span></label>}
      <Numero nombre="Cupos" valor={t.q} poner={(v) => setT({ ...t, q: v })} />
      <section className="fn-seccion"><div><h3>Mínimos</h3><p className="fn-suave">Déjalo en 0 si no quieres pedir un mínimo. Una persona puede contar en más de uno.</p></div>
        {METAS.map((k) => <Numero key={k} nombre={NOMBRE_META[k].nombre} ayuda={z?.hay ? <span className={faltan.includes(k) ? "fn-ama" : undefined}>Hay {cifra(z.hay[k])}</span> : undefined} valor={t[k]} poner={(v) => setT({ ...t, [k]: v })} />)}</section>
      {mal ? <div className="aviso-err" role="alert"><CircleAlert /><div><b>Los mínimos superan los cupos</b><div>{mal}</div></div></div> : faltan.length ? <div className="d-alerta" role="note"><TriangleAlert /><span>No hay suficientes {faltan.map((k) => NOMBRE_META[k].varios).join(" ni ")} en la lista. El mínimo quedará sin cumplir.</span></div> : null}
      {z && !una && z.personas === 0 ? <div className="d-alerta" role="note"><TriangleAlert /><span>Todavía no hay personas de esta ciudad en la selección final.</span></div> : null}
      <Fallo texto={error} />
    </Cajon>
  );
}

// ---------- Una ciudad ----------

export function CambiarCiudad({ valor, opciones }: { valor: string; opciones: { id: string; nombre: string }[] }) {
  const router = useRouter();
  return <label><span className="solo-lector">Cambiar de ciudad</span><select className="input input-sm" value={valor} onChange={(e) => router.push(`${RUTA}?vista=resultado&ciudad=${encodeURIComponent(e.target.value)}`)}>{opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}</select></label>;
}
export function Reabrir({ revision, lugar, nombre }: { revision: number; lugar: string; nombre: string }) {
  const [abre, setAbre] = useState(false), [motivo, setMotivo] = useState(""), { ocupado, error, guardar } = useCambio();
  return <div className="fn-solo-ancho"><MenuAcciones etiqueta={`Más acciones de ${nombre}`} acciones={[{ texto: "Reabrir ciudad", icono: <LockOpen />, peligro: true, hacer: () => setAbre(true) }]} />
    {abre ? <Confirmacion titulo={`¿Reabrir ${nombre}?`} texto="Su resultado vuelve a cambiar si alguien edita la fórmula, los cupos o una decisión. Solo se puede mientras no se hayan enviado correos ni contratos." boton="Reabrir ciudad" icono={<LockOpen />} peligro ocupado={ocupado} error={error} bloqueado={motivo.trim().length < MIN_MOTIVO} alCerrar={() => setAbre(false)} alConfirmar={() => void guardar({ accion: "reabrir", revision, lugar, motivo }, () => setAbre(false))}><Motivo valor={motivo} poner={setMotivo} /></Confirmacion> : null}</div>;
}
export type Empatada = { id: string; nombre: string; detalle: string; notas: string; total: string };
export function DecidirEmpate({ revision, lugar, nombre, cupos, personas }: { revision: number; lugar: string; nombre: string; cupos: number; personas: Empatada[] }) {
  const [abre, setAbre] = useState(false), [elegidos, setElegidos] = useState<string[]>([]), [motivo, setMotivo] = useState(""), { ocupado, error, setError, guardar } = useCambio(), id = useId(), cerrar = () => setAbre(false);
  const enviar = () => (elegidos.length !== cupos ? setError(cupos === 1 ? "Elige quién recibe el cupo." : `Elige ${cupos} personas.`) : void guardar({ accion: "empate", revision, lugar, elegidos, motivo }, cerrar));
  return <><button type="button" className="btn btn-borde fn-solo-ancho" onClick={() => setAbre(true)}>Decidir</button>
    {abre ? <Cajon abierto alCerrar={cerrar} titulo={<h2>Decidir el empate</h2>} etiquetaCerrar="Cerrar sin guardar" pie={<Pie cancelar={cerrar} guardar={enviar} ocupado={ocupado} texto="Guardar decisión" />}>
      <p className="fn-p">{cupos === 1 ? "Queda un cupo" : `Quedan ${cupos} cupos`} en {nombre} y estas {personas.length} personas tienen el mismo puntaje y las mismas notas.</p>
      <fieldset className="fn-grupo"><legend className="lbl">{cupos === 1 ? "Quién recibe el cupo" : `Quiénes reciben los ${cupos} cupos`}</legend>{personas.map((p) => {
        const si = elegidos.includes(p.id), texto = <><span className="fn-crece"><b>{p.nombre}</b><span className="fn-suave">{p.detalle}</span><span className="fn-suave">{p.notas}</span></span><b className="fn-grande">{p.total}</b></>;
        return cupos === 1 ? <Opcion key={p.id} grupo={id} elegida={si} elegir={() => setElegidos([p.id])}>{texto}</Opcion> : <label key={p.id} className={si ? "fn-opcion elegida" : "fn-opcion"}><input type="checkbox" checked={si} disabled={!si && elegidos.length === cupos} onChange={() => setElegidos(si ? elegidos.filter((x) => x !== p.id) : [...elegidos, p.id])} />{texto}</label>;
      })}</fieldset>
      <Motivo valor={motivo} poner={setMotivo} /><Fallo texto={error} />
    </Cajon> : null}</>;
}
export function DecidirMeta({ revision, lugar, texto, faltan }: { revision: number; lugar: string; texto: string; faltan: number }) {
  const [abre, setAbre] = useState(false), [que, setQue] = useState<"pun" | "libre">("pun"), [motivo, setMotivo] = useState(""), { ocupado, error, guardar } = useCambio(), id = useId(), cerrar = () => setAbre(false);
  return <><button type="button" className="btn btn-borde fn-solo-ancho" onClick={() => setAbre(true)}>Decidir</button>
    {abre ? <Cajon abierto alCerrar={cerrar} titulo={<h2>Decidir sobre el mínimo</h2>} etiquetaCerrar="Cerrar sin guardar" pie={<Pie cancelar={cerrar} guardar={() => void guardar({ accion: "meta", revision, lugar, que, motivo }, cerrar)} ocupado={ocupado} texto="Guardar decisión" />}>
      <p className="fn-p">{texto}</p>
      <fieldset className="fn-grupo"><legend className="lbl">Qué hacer con los cupos</legend>
        <Opcion grupo={id} elegida={que === "pun"} elegir={() => setQue("pun")}><span className="fn-crece"><b>Seguir por puntaje</b><span className="fn-suave">Los cupos los ocupan las personas que siguen en la lista. Es lo que se ve ahora.</span></span></Opcion>
        <Opcion grupo={id} elegida={que === "libre"} elegir={() => setQue("libre")}><span className="fn-crece"><b>{faltan === 1 ? "Dejar 1 cupo libre" : `Dejar hasta ${cifra(faltan)} cupos libres`}</b><span className="fn-suave">Se guardan por si aparece alguien de ese grupo, sin romper los demás mínimos.</span></span></Opcion></fieldset>
      <p className="fn-suave">También puedes cambiar el mínimo con el lápiz de «Así queda el grupo».</p>
      <Motivo valor={motivo} poner={setMotivo} /><Fallo texto={error} />
    </Cajon> : null}</>;
}

// ---------- Confirmar ----------

export type ParaConfirmar = { lugares: string[]; huella: string; ciudades: { nombre: string; pais: PaisSlug; cupos: number; detalle: string }[]; fuera: { nombre: string; detalle: string }[]; formulas: { nombre: string; criterios: string; puntos: string }[]; manos: number; total: number };
export function Confirmar({ revision, datos: d, boton, titulo }: { revision: number; datos: ParaConfirmar; boton: string; titulo: string }) {
  const [abre, setAbre] = useState(false), { ocupado, error, guardar } = useCambio(), cerrar = () => setAbre(false);
  return <><button type="button" className="btn btn-primario fn-solo-ancho" disabled={!d.lugares.length} onClick={() => setAbre(true)}><Check />{boton}</button>
    {abre ? <Cajon abierto alCerrar={cerrar} titulo={<h2>{titulo}</h2>} etiquetaCerrar="Cerrar sin confirmar" pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={cerrar}>Volver</button><button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void guardar({ accion: "confirmar", revision, lugares: d.lugares, huella: d.huella }, cerrar)}>{ocupado ? <LoaderCircle className="giro" /> : <Lock />}{ocupado ? "Confirmando…" : "Confirmar selección"}</button></>}>
      {d.fuera.length ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>{d.fuera.length === 1 ? "Una ciudad queda por fuera" : `${d.fuera.length} ciudades quedan por fuera`}</b>{d.fuera.map((x) => <div key={x.nombre}>{x.nombre}: {x.detalle}</div>)}</div></div> : null}
      <section aria-label="Ciudades"><ul className="fn-lista">{d.ciudades.map((x) => <li key={x.nombre}><Bandera pais={x.pais} /><span className="fn-crece"><b>{x.nombre}</b><span className="fn-suave">{x.detalle}</span></span><b>{cuantas(x.cupos, "cupo", "cupos")}</b></li>)}</ul><div className="fn-linea"><b>Total</b><b>{cifra(d.total)}</b></div></section>
      <section className="fn-seccion"><h3>Con qué se calculó</h3><ul className="fn-lista">{d.formulas.map((x) => <li key={x.nombre}><span className="fn-crece"><b>{x.nombre}</b><span>{x.criterios}</span><span className="fn-suave">{x.puntos}</span></span></li>)}<li><span className="fn-crece">Cambios a mano</span><b>{cifra(d.manos)}</b></li></ul></section>
      <p className="fn-p">Se bloquean la fórmula, los cupos y las decisiones de estas ciudades. Las demás se pueden seguir cambiando. No se envía ningún correo: eso se hace aparte, en Correos.</p>
      <Fallo texto={error} />
    </Cajon> : null}</>;
}

// ---------- Una persona ----------

export function VerPersona({ id, nombre, puede, children }: { id: string; nombre: string; puede: boolean; children?: ReactNode }) {
  const [abre, setAbre] = useState(false);
  return <>{children ? <button type="button" className="fn-enlace" onClick={() => setAbre(true)}>{children}</button> : <button type="button" className="btn-ico" aria-label={`Ver a ${nombre}`} title="Ver detalle" onClick={() => setAbre(true)}><ChevronRight /></button>}{abre ? <Persona {...{ id, nombre, puede }} cerrar={() => setAbre(false)} /> : null}</>;
}
const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
function Persona({ id, nombre, puede, cerrar }: { id: string; nombre: string; puede: boolean; cerrar: () => void }) {
  const [p, setP] = useState<PersonaVista | null>(null), [falla, setFalla] = useState(""), [edita, setEdita] = useState(false), [motivo, setMotivo] = useState(""), { ocupado, error, guardar } = useCambio();
  useEffect(() => { let vigente = true; void verPersona<PersonaVista>(id).then((r) => { if (!vigente) return; if (r.ok) setP(r.datos); else setFalla(r.mensaje); }); return () => { vigente = false; }; }, [id]);
  const cambia = puede && p && !p.bloqueada, accion = p?.conCupo ? "Pasar a lista de espera" : "Dar un cupo";
  return (
    <Cajon abierto alCerrar={cerrar} titulo={<><h2>{nombre}</h2>{p ? <p className="fn-suave">{p.radicado}. {p.ciudad}, {p.edad} años{p.edad < 18 ? " (menor de edad)" : ""}</p> : null}</>} etiquetaCerrar="Cerrar el detalle" cerrarFuera={!edita}
      pie={!p ? undefined : edita ? <><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => setEdita(false)}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado || motivo.trim().length < MIN_MOTIVO} onClick={() => void guardar({ accion: "mano", revision: p.revision, id, da: p.conCupo ? "no" : "si", motivo }, cerrar)}>{ocupado ? <LoaderCircle className="giro" /> : null}{ocupado ? "Guardando…" : accion}</button></>
        : <><Link className="btn btn-borde" href={`/admin/inscritos/${id}`}><UserRound />Ver la ficha</Link>{cambia && !p.mano ? <button type="button" className="btn btn-borde fn-solo-ancho" onClick={() => setEdita(true)}>{accion}</button> : null}</>}>
      <Fallo texto={falla} />
      {!p ? (falla ? null : <p className="fn-bien fn-carga" role="status"><LoaderCircle className="giro" />Cargando…</p>) : <>
        <div className="fn-cabper"><div><span className={p.conCupo ? "chip c-si" : "chip c-alerta"}>{p.conCupo ? "Con cupo" : "Lista de espera"}</span><p className="fn-p">{p.razon}</p><p className="fn-suave">{p.conCupo ? `Puesto ${p.puesto} de ${p.de}` : `Número ${p.puesto} en la lista`}</p></div>{p.total !== null ? <div className="fn-puntaje"><b>{cifra(p.total)}</b><span className="fn-suave">puntos</span></div> : null}</div>
        {p.mano ? <div className="aviso-info"><UserCheck /><div><b>Cambio a mano</b><div>Motivo: {p.mano.motivo}</div><div className="fn-suave">{p.mano.por}, {fecha.format(p.mano.en)}</div>{cambia ? <button type="button" className="btn btn-texto fn-solo-ancho" disabled={ocupado} onClick={() => void guardar({ accion: "quitarMano", revision: p.revision, id }, cerrar)}>Volver al resultado de la fórmula</button> : null}</div></div> : null}
        {p.partes ? <section aria-label="De dónde sale el puntaje"><h3 className="fn-h3">De dónde sale el puntaje</h3><p className="fn-suave">{p.formula}</p>
          <ul className="fn-lista">{p.partes.map((x) => <li key={x.nombre}><span className="fn-crece"><b>{x.nombre}</b><span className="fn-suave">{x.detalle} × {x.peso} %</span></span><b>{cifra(x.resultado)}</b></li>)}{p.puntos.map((x) => <li key={x.nombre}><span className="fn-crece"><b>{x.nombre}</b><span className="fn-suave">Punto adicional</span></span><b>+{cifra(x.puntos)}</b></li>)}</ul>
          {p.tope ? <p className="fn-suave">Sus puntos adicionales llegan al máximo por persona.</p> : p.puntos.length ? null : <p className="fn-suave">No recibió puntos adicionales.</p>}
          <p className="fn-nota"><Lock />Solo Administración y Dirección ven este detalle.</p></section>
          : <div className="fn-gris"><Lock /><span>El detalle del puntaje lo ven Administración y Dirección, porque puede revelar datos sensibles.</span></div>}
        {edita ? <><Motivo valor={motivo} poner={setMotivo} />{p.efecto ? <div className="d-alerta" role="note"><TriangleAlert /><span>{p.efecto}</span></div> : null}</> : null}
        <Fallo texto={error} />
      </>}
    </Cajon>
  );
}
