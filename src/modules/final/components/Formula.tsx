"use client";
// Cambios de la fórmula: porcentajes y criterios, puntos adicionales, reglas, y crear o quitar la fórmula propia de una ciudad.
// Aquí solo se revisa para ayudar; el servidor vuelve a revisar todo.
import { ArrowLeft, CircleAlert, CircleCheck, Eye, EyeOff, Info, Lock, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import type { PaisSlug } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { BASICOS, cifra, criteriosDe, cuantas, Extra, MAX_EXTRAS, NOMBRE_BASICO, NOMBRE_EMPATE, opcionesEn, Punto, Reglas, RUTA, vigentes, type Basico, type Formula, type Pregunta } from "../config";
import { aNumero, aTexto, useCambio } from "./peticiones";
import { Fallo, Numero, Opcion, Pie } from "./Piezas";

type Base = { revision: number; /** null: la general. */ lugar: string | null; nombre: string; formula: Formula; preguntas: Pregunta[]; paises: PaisSlug[] };
const nuevoId = (): string => `x${Math.random().toString(36).slice(2, 10)}`;
const alcanceDe = (b: Base): string => (b.lugar ? `Solo para ${b.nombre}` : "Fórmula general");

export function ElegirFormula({ valor, opciones }: { valor: string; opciones: { id: string; nombre: string }[] }) {
  const router = useRouter();
  return <label className="campo fn-elige"><span className="lbl">Fórmula que ves</span><select className="input input-sm" value={valor} onChange={(e) => router.push(e.target.value ? `${RUTA}?ciudad=${encodeURIComponent(e.target.value)}` : RUTA, { scroll: false })}><option value="">Fórmula general</option>{opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}</select></label>;
}
export function CrearPropia({ revision, lugar }: { revision: number; lugar: string }) {
  const { ocupado, error, guardar } = useCambio();
  return <div className="fn-solo-ancho"><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void guardar({ accion: "crearPropia", revision, lugar }, () => {})}><Plus />Crear fórmula propia</button><Fallo texto={error} /></div>;
}
export function UsarGeneral({ revision, lugar, nombre }: { revision: number; lugar: string; nombre: string }) {
  const [abre, setAbre] = useState(false), { ocupado, error, guardar } = useCambio();
  return <><button type="button" className="btn btn-borde fn-solo-ancho" onClick={() => setAbre(true)}><RotateCcw />Usar la general</button>
    {abre ? <Confirmacion titulo={`¿Usar la fórmula general en ${nombre}?`} texto="Se borran sus porcentajes, criterios, puntos y reglas propios, y su resultado se calcula otra vez con la general." boton="Usar la general" icono={<Trash2 />} peligro ocupado={ocupado} error={error} alCerrar={() => setAbre(false)} alConfirmar={() => void guardar({ accion: "usarGeneral", revision, lugar }, () => setAbre(false))} /> : null}</>;
}

// ---------- Porcentajes y criterios ----------

export function EditarPorcentajes(b: Base) {
  const [abre, setAbre] = useState(false);
  return <><button type="button" className="btn btn-borde fn-solo-ancho" onClick={() => setAbre(true)}><Pencil />Editar</button>{abre ? <FormPorcentajes {...b} cerrar={() => setAbre(false)} /> : null}</>;
}
type ExtraTexto = Omit<Extra, "peso"> & { peso: string };
function FormPorcentajes({ cerrar, ...b }: Base & { cerrar: () => void }) {
  const [pesos, setPesos] = useState<Record<Basico, string>>({ nota: String(b.formula.pesos.nota), pru: String(b.formula.pesos.pru), ent: String(b.formula.pesos.ent) });
  const [extras, setExtras] = useState<ExtraTexto[]>(b.formula.extras.map((x) => ({ ...x, peso: String(x.peso) }))), [edita, setEdita] = useState<ExtraTexto | "nuevo" | null>(null), { ocupado, error, guardar } = useCambio();
  const n = (t: string) => aNumero(t) || 0, total = BASICOS.reduce((t, k) => t + n(pesos[k]), 0) + extras.reduce((t, x) => t + n(x.peso), 0), sinPeso = extras.find((x) => !n(x.peso));
  if (edita) return <FormCriterio b={b} inicial={edita === "nuevo" ? null : edita} usadas={extras.filter((x) => x !== edita).map((x) => x.pregunta)} volver={() => setEdita(null)} cerrar={cerrar} listo={(x) => { setExtras(edita === "nuevo" ? [...extras, x] : extras.map((y) => (y === edita ? x : y))); setEdita(null); }} />;
  const enviar = () => void guardar({ accion: "porcentajes", revision: b.revision, lugar: b.lugar, valor: { pesos: { nota: n(pesos.nota), pru: n(pesos.pru), ent: n(pesos.ent) }, extras: extras.map((x) => ({ ...x, peso: n(x.peso) })) } }, cerrar);
  return (
    <Cajon abierto alCerrar={cerrar} titulo={<><h2>Criterios y porcentajes</h2><p className="fn-suave">{alcanceDe(b)}. Deben sumar 100 %.</p></>} etiquetaCerrar="Cerrar sin guardar" pie={<Pie cancelar={cerrar} guardar={enviar} ocupado={ocupado} bloqueado={total !== 100 || Boolean(sinPeso)} />}>
      {BASICOS.map((k) => <Numero key={k} nombre={NOMBRE_BASICO[k].nombre} ayuda={NOMBRE_BASICO[k].detalle} valor={pesos[k]} poner={(v) => setPesos({ ...pesos, [k]: v })} sufijo="%" />)}
      {extras.map((x) => (
        <div key={x.id} className="fn-numero"><b>{x.nombre}</b>
          <span className="fn-casilla"><button type="button" className="btn-ico" aria-label={`Editar «${x.nombre}»`} title="Editar" onClick={() => setEdita(x)}><Pencil /></button><button type="button" className="btn-ico fn-rojo" aria-label={`Quitar «${x.nombre}»`} title="Quitar" onClick={() => setExtras(extras.filter((y) => y !== x))}><Trash2 /></button>
            <input type="text" inputMode="numeric" className="input input-sm" aria-label={`Porcentaje de ${x.nombre}`} value={x.peso} onChange={(e) => setExtras(extras.map((y) => (y === x ? { ...x, peso: e.target.value.replace(/\D/g, "").slice(0, 3) } : y)))} />%</span></div>
      ))}
      {extras.length < MAX_EXTRAS ? <div><button type="button" className="btn btn-borde" onClick={() => setEdita("nuevo")}><Plus />Agregar criterio</button></div> : null}
      <div className="fn-total"><span>Total</span><span aria-live="polite">{total} %</span></div>
      {total !== 100 ? <div className="aviso-err" role="alert"><CircleAlert /><div><b>Los porcentajes deben sumar 100 %</b><div>Suman {total} %. {total < 100 ? `Falta ${100 - total}` : `Sobra ${total - 100}`} %.</div></div></div>
        : sinPeso ? <Fallo texto={`Escribe el porcentaje de «${sinPeso.nombre}», o quítalo.`} /> : <p className="fn-bien"><CircleCheck />Suman 100 %</p>}
      <Fallo texto={error} />
    </Cajon>
  );
}
const SUGERIDO: Record<string, string> = { ingresos: "Ingresos del hogar", horas: "Horas disponibles" };
function FormCriterio({ b, inicial, usadas, volver, cerrar, listo }: { b: Base; inicial: ExtraTexto | null; usadas: string[]; volver: () => void; cerrar: () => void; listo: (x: ExtraTexto) => void }) {
  const lista = b.preguntas.filter((q) => q.criterio && b.paises.every((p) => q.paises.includes(p)) && !usadas.includes(q.id));
  const [pregunta, setPregunta] = useState(inicial?.pregunta ?? ""), [nombre, setNombre] = useState(inicial?.nombre ?? ""), [peso, setPeso] = useState(inicial?.peso ?? ""), [valores, setValores] = useState<Record<string, string>>(Object.fromEntries(Object.entries(inicial?.valores ?? {}).map(([k, v]) => [k, String(v)]))), [error, setError] = useState("");
  const q = lista.find((x) => x.id === pregunta), opciones = q ? opcionesEn(q, b.paises) : [];
  const elegir = (id: string) => { setPregunta(id); setValores({}); setNombre(SUGERIDO[id] ?? ""); setError(""); };
  function agregar() {
    if (!q) return setError("Elige una pregunta del formulario.");
    const x = Extra.safeParse({ id: inicial?.id ?? nuevoId(), pregunta, nombre, peso: aNumero(peso) || 0, valores: Object.fromEntries(opciones.map((o) => [o.id, aNumero(valores[o.id] ?? "") || 0])) });
    if (!x.success) return setError(x.error.issues[0]!.message);
    listo({ ...x.data, peso: String(x.data.peso) });
  }
  return (
    <Cajon abierto alCerrar={cerrar} titulo={<><h2>{inicial ? "Editar criterio" : "Agregar criterio"}</h2><p className="fn-suave">{b.lugar ? `Solo para ${b.nombre}.` : "Para todas las ciudades que usan la general."}</p></>} etiquetaCerrar="Cerrar sin guardar"
      pie={<><button type="button" className="btn btn-borde" onClick={volver}><ArrowLeft />Volver</button><button type="button" className="btn btn-primario" onClick={agregar}>{inicial ? "Listo" : "Agregar"}</button></>}>
      <label className="campo"><span className="lbl">Pregunta del formulario</span><select className="input input-sm" value={pregunta} onChange={(e) => elegir(e.target.value)}><option value="">Elige una pregunta</option>{lista.map((x) => <option key={x.id} value={x.id}>{x.texto}</option>)}</select></label>
      <label className="campo"><span className="lbl">Nombre corto</span><input type="text" className="input input-sm" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
      <Numero nombre="Cuánto pesa en el puntaje final" valor={peso} poner={setPeso} sufijo="%" />
      {opciones.length ? <section className="fn-seccion"><div><h3>Cuánto vale cada respuesta</h3><p className="fn-suave">De 0 a 100. Quien no respondió recibe 0.</p></div>
        {opciones.map((o) => <Numero key={o.id} nombre={o.etiqueta} valor={valores[o.id] ?? ""} poner={(v) => setValores({ ...valores, [o.id]: v })} />)}</section> : null}
      {q?.sensible ? <div className="aviso-info"><Lock /><span>Es un dato sensible. Solo Administración y Dirección ven lo que respondió cada persona y su puntaje total.</span></div> : null}
      <Fallo texto={error} />
    </Cajon>
  );
}

// ---------- Puntos adicionales ----------

export function AgregarPuntos(b: Base) {
  const [abre, setAbre] = useState(false);
  return <><button type="button" className="btn btn-borde fn-solo-ancho" onClick={() => setAbre(true)}><Plus />Agregar</button>{abre ? <FormPuntos {...b} cerrar={() => setAbre(false)} /> : null}</>;
}
export function AccionesPunto({ punto, reciben, ...b }: Base & { punto: Punto; reciben: number | null }) {
  const [abre, setAbre] = useState<"" | "editar" | "activar" | "borrar">(""), { ocupado, error, setError, guardar } = useCambio(), cerrar = () => { setAbre(""); setError(""); };
  const con = (valor: Punto[]) => void guardar({ accion: "puntos", revision: b.revision, lugar: b.lugar, valor }, cerrar), alternar = () => (punto.activo || punto.puntos ? con(b.formula.puntos.map((p) => (p.id === punto.id ? { ...p, activo: !p.activo } : p))) : setAbre("activar"));
  return <div className="fn-acc fn-solo-ancho">
    <button type="button" className="btn-ico" aria-label={`Editar ${punto.nombre}`} title="Editar" onClick={() => setAbre("editar")}><Pencil /></button>
    <MenuAcciones etiqueta={`Más acciones de ${punto.nombre}`} acciones={[{ texto: punto.activo ? "Apagar" : "Activar", icono: punto.activo ? <EyeOff /> : <Eye />, hacer: alternar }, { texto: "Eliminar", icono: <Trash2 />, peligro: true, hacer: () => setAbre("borrar") }]} />
    {abre === "editar" || abre === "activar" ? <FormPuntos {...b} punto={abre === "activar" ? { ...punto, activo: true } : punto} reciben={reciben} cerrar={cerrar} /> : null}
    {abre === "borrar" ? <Confirmacion titulo={`¿Eliminar los puntos por «${punto.nombre}»?`} texto={`Dejan de sumar ${b.lugar ? `en ${b.nombre}` : "en las ciudades que usan la fórmula general"} y el resultado se calcula otra vez. Si solo quieres probar, apágalos.`} boton="Eliminar" icono={<Trash2 />} peligro ocupado={ocupado} error={error} alCerrar={cerrar} alConfirmar={() => con(b.formula.puntos.filter((p) => p.id !== punto.id))} /> : null}
    {!abre && error ? <Confirmacion titulo="No se guardó el cambio" texto={error} alCerrar={cerrar} /> : null}
  </div>;
}
function FormPuntos({ punto, reciben = null, cerrar, ...b }: Base & { punto?: Punto; reciben?: number | null; cerrar: () => void }) {
  const [nombre, setNombre] = useState(punto?.nombre ?? ""), [pregunta, setPregunta] = useState(punto?.pregunta ?? ""), [respuestas, setRespuestas] = useState<string[]>(punto?.respuestas ?? []), [puntos, setPuntos] = useState(aTexto(punto?.puntos ?? null)), [activo, setActivo] = useState(punto?.activo ?? true), { ocupado, error, setError, guardar } = useCambio();
  const lista = b.preguntas.filter((q) => b.paises.some((p) => q.paises.includes(p))), q = lista.find((x) => x.id === pregunta), n = aNumero(puntos);
  function enviar() {
    if (!q) return setError("Elige la pregunta del formulario.");
    if (puntos && Number.isNaN(n)) return setError("Escribe los puntos con un número, por ejemplo 2,5.");
    const x = Punto.safeParse({ id: punto?.id ?? nuevoId(), nombre, pregunta, respuestas, puntos: puntos ? n : null, activo });
    if (!x.success) return setError(x.error.issues[0]!.message);
    void guardar({ accion: "puntos", revision: b.revision, lugar: b.lugar, valor: punto ? b.formula.puntos.map((p) => (p.id === punto.id ? x.data : p)) : [...b.formula.puntos, x.data] }, cerrar);
  }
  return (
    <Cajon abierto alCerrar={cerrar} titulo={<><h2>{punto ? `Puntos por «${punto.nombre}»` : "Agregar puntos adicionales"}</h2><p className="fn-suave">{alcanceDe(b)}.</p></>} etiquetaCerrar="Cerrar sin guardar" pie={<Pie cancelar={cerrar} guardar={enviar} ocupado={ocupado} texto={punto ? "Guardar" : "Agregar"} />}>
      <label className="campo"><span className="lbl">Nombre corto</span><input type="text" className="input input-sm" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
      <label className="campo"><span className="lbl">Pregunta del formulario</span><select className="input input-sm" value={pregunta} onChange={(e) => { setPregunta(e.target.value); setRespuestas([]); }}><option value="">Elige una pregunta</option>{lista.map((x) => <option key={x.id} value={x.id}>{x.texto}</option>)}</select></label>
      {q ? <fieldset className="fn-grupo"><legend className="lbl">Quiénes los reciben</legend>{opcionesEn(q, b.paises).map((o) => <label key={o.id} className="fn-marca"><input type="checkbox" checked={respuestas.includes(o.id)} onChange={() => setRespuestas(respuestas.includes(o.id) ? respuestas.filter((r) => r !== o.id) : [...respuestas, o.id])} />{o.etiqueta}</label>)}</fieldset> : null}
      <Numero nombre="Puntos que suma" valor={puntos} poner={setPuntos} decimal />
      <label className="fn-marca"><input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} /><b>Activo</b></label>
      {reciben !== null ? <div className="aviso-info"><Info /><span>Con las respuestas guardadas, {cuantas(reciben, "persona recibe", "personas reciben")} estos puntos cuando están activos.</span></div> : null}
      <Fallo texto={error} />
    </Cajon>
  );
}

// ---------- Reglas ----------

export function EditarReglas(b: Base) {
  const [abre, setAbre] = useState(false);
  return <><button type="button" className="btn-ico fn-solo-ancho" aria-label="Editar reglas" title="Editar reglas" onClick={() => setAbre(true)}><Pencil /></button>{abre ? <FormReglas {...b} cerrar={() => setAbre(false)} /> : null}</>;
}
function FormReglas({ cerrar, ...b }: Base & { cerrar: () => void }) {
  const r = b.formula.reglas, [pide, setPide] = useState(r.minimo > 0), [minimo, setMinimo] = useState(r.minimo ? aTexto(r.minimo) : ""), [maximo, setMaximo] = useState(String(r.maximo)), [empate, setEmpate] = useState(r.empate), { ocupado, error, setError, guardar } = useCambio(), id = useId();
  function enviar() {
    const m = aNumero(minimo);
    if (pide && !(m >= 1)) return setError("La nota va de 1 a 5.");
    const x = Reglas.safeParse({ minimo: pide ? m : 0, maximo: aNumero(maximo) || 0, empate });
    if (!x.success) return setError(x.error.issues[0]!.message);
    void guardar({ accion: "reglas", revision: b.revision, lugar: b.lugar, valor: x.data }, cerrar);
  }
  return (
    <Cajon abierto alCerrar={cerrar} titulo={<><h2>Editar reglas</h2><p className="fn-suave">{alcanceDe(b)}.</p></>} etiquetaCerrar="Cerrar sin guardar" pie={<Pie cancelar={cerrar} guardar={enviar} ocupado={ocupado} texto="Guardar reglas" />}>
      <div className="fn-grupo"><label className="fn-marca"><input type="checkbox" checked={pide} onChange={(e) => setPide(e.target.checked)} /><b>Pedir una nota mínima de entrevista</b></label>
        {pide ? <Numero nombre="Nota mínima, de 1 a 5" ayuda="Quien no llega no recibe cupo ni queda en la lista de espera." valor={minimo} poner={setMinimo} decimal /> : null}</div>
      <Numero nombre="Máximo de puntos adicionales por persona" valor={maximo} poner={setMaximo} />
      <fieldset className="fn-grupo"><legend className="lbl">Si dos personas empatan</legend>{(["ent", "pru"] as const).map((k) => <Opcion key={k} grupo={id} elegida={empate === k} elegir={() => setEmpate(k)}><span>{NOMBRE_EMPATE[k]}</span></Opcion>)}<p className="fn-suave">Si siguen iguales, una persona decide y escribe el motivo.</p></fieldset>
      <Fallo texto={error} />
    </Cajon>
  );
}

// ---------- Ejemplo ----------

const DE_EJEMPLO: Record<string, string> = { nota: "80", pru: "70", ent: "75" };
export function Ejemplo({ formula, nombre }: { formula: Formula; nombre: string }) {
  const [notas, setNotas] = useState(DE_EJEMPLO), [suma, setSuma] = useState<string[]>(vigentes(formula).slice(0, 1).map((p) => p.id)), criterios = criteriosDe(formula), puntos = vigentes(formula);
  const de = (id: string) => notas[id] ?? "60", valor = (id: string) => Math.min(100, aNumero(de(id)) || 0), base = criterios.reduce((t, c) => t + valor(c.id) * c.peso, 0) / 100, extra = Math.min(formula.reglas.maximo, puntos.filter((p) => suma.includes(p.id)).reduce((t, p) => t + p.puntos!, 0));
  return (
    <section className="caja fn-ejemplo" aria-labelledby="fn-ej"><h2 id="fn-ej" className="h-caja">Ejemplo de cálculo</h2><p className="fn-suave">{nombre ? `Con la fórmula de ${nombre}.` : "Cambia las notas para probar."} No guarda nada.</p>
      {criterios.map((c) => <div key={c.id} className="fn-cuenta"><span>{c.nombre}</span><input type="text" inputMode="decimal" className="input input-sm" aria-label={`${c.nombre} de ejemplo`} value={de(c.id)} onChange={(e) => setNotas({ ...notas, [c.id]: e.target.value.replace(/[^\d.,]/g, "").slice(0, 5) })} /><span className="fn-suave">× {c.peso} %</span><b>{cifra((valor(c.id) * c.peso) / 100)}</b></div>)}
      <div className="fn-linea"><span>Con los porcentajes</span><b>{cifra(base)}</b></div>
      {puntos.map((p) => <label key={p.id} className="fn-marca"><input type="checkbox" checked={suma.includes(p.id)} onChange={() => setSuma(suma.includes(p.id) ? suma.filter((x) => x !== p.id) : [...suma, p.id])} /><span className="fn-crece">{p.nombre}</span><b>+{cifra(p.puntos!)}</b></label>)}
      <div className="fn-linea fn-final"><span>Puntaje final</span><b aria-live="polite">{cifra(base + extra)}</b></div>
    </section>
  );
}
