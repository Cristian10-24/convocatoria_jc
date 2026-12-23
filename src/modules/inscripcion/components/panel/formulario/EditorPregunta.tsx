"use client";
// Panel lateral de una pregunta: agregarla al borrador o editarla. Revisa lo mismo que el servidor.
import { ArrowDown, ArrowUp, ListChecks, LoaderCircle, Lock, Plus, Save, TriangleAlert, Users, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import type { IdPaso } from "../../../config/tipos";
import {
  cuantas, erroresPregunta, llevaOpciones, NOMBRE_PASO, NOMBRE_TIPO, opcionesEn, ORDEN_PAISES, PASOS_FORM, sensible, TIPOS, todasLasOpciones,
  type AccionFormulario, type Campos, type ErroresPregunta, type Op, type Pregunta, type Uso,
} from "../../../formulario/modelo";
import type { PaisAbierto } from "../../../formulario/service";

/** Todavía no existe: su identificador lo asigna el servidor. */
const NUEVA = "nueva";
export const preguntaNueva = (paso: IdPaso): Pregunta => ({
  id: NUEVA, original: false, oculta: false, texto: "", vos: "", ayuda: "", ayudaVos: "", paso: paso === "ubicacion" ? "personales" : paso, tipo: "texto", opciones: [], limites: null,
  paises: [...ORDEN_PAISES], si: paso === "acudiente" ? "menor" : null, obligatoria: true,
});

type Rango = { min: string; max: string };
type Props = { inicial: Pregunta; lista: Pregunta[]; uso: Uso; abiertos: PaisAbierto[]; ocupado: boolean; error: string; erroresServidor: ErroresPregunta; alGuardar: (a: AccionFormulario) => void; alCerrar: () => void };
const numero = (t: string) => (t.trim() ? Number(t.replace(",", ".")) : Number.NaN);
const RESPUESTA = { campo: "", opcion: "" };

export default function EditorPregunta({ inicial, lista, uso, abiertos, ocupado, error, erroresServidor, alGuardar, alCerrar }: Props) {
  const id = useId();
  const [q, setQ] = useState<Pregunta>(inicial);
  const [limita, setLimita] = useState(Boolean(inicial.limites));
  const [rangos, setRangos] = useState(() => Object.fromEntries(ORDEN_PAISES.map((p) => [p, { min: String(inicial.limites?.[p]?.min ?? ""), max: String(inicial.limites?.[p]?.max ?? "") }])) as Record<PaisSlug, Rango>);
  const [paisOpciones, setPaisOpciones] = useState<PaisSlug>(inicial.paises[0] ?? "col");
  const [propios, setPropios] = useState<ErroresPregunta | null>(null);
  const nueva = inicial.id === NUEVA, fija = inicial.fija, respuestas = cuantas(uso, inicial.id), criterios = uso.criterios[inicial.id] ?? [];
  const errores = propios ?? erroresServidor;
  const primera = Object.keys(errores)[0];
  useEffect(() => { if (primera) document.getElementById(`${id}-${primera}`)?.scrollIntoView({ block: "center" }); }, [id, primera, errores]);
  const pon = (x: Partial<Campos>) => { setQ({ ...q, ...x }); setPropios({}); };
  const falla = (campo: keyof ErroresPregunta) => (errores[campo] ? <span className="err" id={`${id}-${campo}`} role="alert">{errores[campo]}</span> : null);
  const marca = (campo: keyof ErroresPregunta) => (errores[campo] ? { "aria-invalid": true, "aria-describedby": `${id}-${campo}` } : {});
  const porPais = !Array.isArray(q.opciones), pais = q.paises.includes(paisOpciones) ? paisOpciones : q.paises[0] ?? "col", opciones = opcionesEn(q, pais);
  const ponOpciones = (l: Op[]) => pon({ opciones: Array.isArray(q.opciones) ? l : { ...q.opciones, [pais]: l } });
  const mueve = (i: number, j: number) => { const l = [...opciones]; l.splice(j, 0, l.splice(i, 1)[0]!); ponOpciones(l); };
  const depende = q.si && q.si !== "menor" ? q.si : null;
  const candidatas = lista.filter((x) => x.id !== q.id && llevaOpciones(x.tipo) && !x.bloqueada && (!x.oculta || x.id === depende?.campo)), elegida = candidatas.find((x) => x.id === depende?.campo);
  const motivoTipo = inicial.original ? "El sistema ya usa esta respuesta: su tipo no cambia." : respuestas ? "Ya hay respuestas: su tipo no cambia." : "";

  function guardar() {
    const limites = q.tipo === "numero" && limita ? Object.fromEntries(q.paises.map((p) => [p, { min: numero(rangos[p].min), max: numero(rangos[p].max) }])) : null;
    const { texto, vos, ayuda, ayudaVos, paso, tipo, paises, si, obligatoria } = q;
    const pregunta: Campos = { texto: texto.trim(), vos: vos.trim(), ayuda: ayuda.trim(), ayudaVos: ayudaVos.trim(), paso, tipo, opciones: recortar(q.opciones), limites, paises, si, obligatoria };
    const e = erroresPregunta({ ...pregunta, id: inicial.id }, lista, nueva ? undefined : inicial, uso);
    if (limites && !fija && Object.values(limites).some((l) => Number.isNaN(l.min) || Number.isNaN(l.max))) e.limites = "Escribe los dos números en cada país.";
    setPropios(e);
    if (Object.keys(e).length) return;
    setPropios(null);
    alGuardar(nueva ? { accion: "agregar", pregunta } : { accion: "editar", id: inicial.id, pregunta });
  }

  const reciben = nueva ? abiertos.filter((a) => a.inscritos && q.paises.includes(a.pais)) : [];
  return (
    <Cajon abierto alCerrar={alCerrar} titulo={<h2>{nueva ? "Agregar pregunta" : "Editar pregunta"}</h2>} etiquetaCerrar="Cerrar sin guardar"
      pie={<>
        <button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="btn btn-primario" disabled={ocupado} onClick={guardar}>{ocupado ? <LoaderCircle className="giro" /> : nueva ? <Plus /> : <Save />}{nueva ? "Agregar al borrador" : "Guardar en el borrador"}</button>
      </>}>
      {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      {criterios.length ? <div className="d-alerta fm-aviso"><ListChecks /><div><b>Se usa en un criterio de la fase 1</b><br />{criterios.length === 1 ? `El criterio «${criterios[0]}» depende` : `Los criterios ${criterios.map((c) => `«${c}»`).join(", ")} dependen`} de esta pregunta. Si cambias sus opciones o países, revísalo en Selección, Fase 1.</div></div> : null}
      {reciben.length ? <div className="d-alerta fm-aviso"><Users /><div><b>{reciben.map((a) => `${a.inscritos.toLocaleString("es")} ${a.inscritos === 1 ? "persona" : "personas"} de ${NOMBRE_PAIS[a.pais]}`).join(", ")} ya se {reciben.length === 1 && reciben[0]!.inscritos === 1 ? "inscribió" : "inscribieron"}</b><br />En su ficha no saldrá esta respuesta. Solo la verá quien se inscriba después de publicar.</div></div> : null}
      {fija ? <div className="fm-nota"><Lock /><div><b>El sistema necesita esta pregunta</b><br />{fija} Puedes cambiar el texto y la ayuda.</div></div> : null}
      {inicial.notas?.length ? <div className="aviso-info"><span>{inicial.notas.join(" ")}</span></div> : null}

      <label className="campo"><span className="lbl">Pregunta</span><textarea className="input fm-texto" rows={2} maxLength={200} value={q.texto} {...marca("texto")} onChange={(e) => pon({ texto: e.target.value })} />{falla("texto")}</label>
      {q.paises.includes("uy") ? <label className="campo"><span className="lbl">Pregunta en Uruguay, de vos <span className="fm-opc">(opcional)</span></span><textarea className="input fm-texto" rows={2} maxLength={200} value={q.vos} onChange={(e) => pon({ vos: e.target.value })} /></label> : null}
      <label className="campo"><span className="lbl">Ayuda <span className="fm-opc">(opcional)</span></span><input className="input input-sm" maxLength={300} value={q.ayuda} onChange={(e) => pon({ ayuda: e.target.value })} /></label>
      {q.paises.includes("uy") ? <label className="campo"><span className="lbl">Ayuda en Uruguay, de vos <span className="fm-opc">(opcional)</span></span><input className="input input-sm" maxLength={300} value={q.ayudaVos} onChange={(e) => pon({ ayudaVos: e.target.value })} /></label> : null}

      <label className="campo"><span className="lbl">Paso</span>
        <select className="input input-sm" value={q.paso} disabled={Boolean(fija) || sensible(q.id)} {...marca("paso")} onChange={(e) => { const paso = e.target.value as Campos["paso"]; pon({ paso, si: paso === "acudiente" ? "menor" : q.paso === "acudiente" ? null : q.si }); }}>
          {PASOS_FORM.filter((p) => p !== "ubicacion" || q.paso === p).map((p) => <option key={p} value={p}>{NOMBRE_PASO[p]}</option>)}</select>{falla("paso")}
        {sensible(q.id) ? <span className="ayuda">Es un dato sensible: se queda en este paso, donde se explica cómo se cuida.</span> : !inicial.original && q.paso === "sociodemograficos" ? <span className="ayuda">Lo que se pregunta aquí se trata como dato sensible: solo lo ve quien tiene ese permiso.</span> : null}</label>
      <label className="campo"><span className="lbl">Tipo de respuesta</span>
        <select className="input input-sm" value={q.tipo} disabled={Boolean(motivoTipo)} {...marca("tipo")} onChange={(e) => { const tipo = e.target.value as Campos["tipo"]; pon({ tipo, opciones: llevaOpciones(tipo) && Array.isArray(q.opciones) && !q.opciones.length ? [{ id: "", texto: "" }, { id: "", texto: "" }] : q.opciones }); }}>
          {TIPOS.map((t) => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}</select>{falla("tipo")}
        {motivoTipo ? <span className="ayuda">{motivoTipo}</span> : null}</label>

      {q.tipo === "numero" && !fija && (inicial.limites || !inicial.original) ? (
        <fieldset className="fm-grupo-campos"><legend>Valores permitidos</legend>
          {inicial.original ? null : <label className="fm-check"><input type="checkbox" checked={limita} onChange={(e) => { setLimita(e.target.checked); setPropios({}); }} />Limitar los valores en cada país</label>}
          {limita ? ORDEN_PAISES.filter((p) => q.paises.includes(p)).map((p) => (
            <div key={p} className="fm-rango"><span>{NOMBRE_PAIS[p]}</span>
              {(["min", "max"] as const).map((k) => <label key={k}><span>{k === "min" ? "De" : "a"}</span><input className="input input-sm" inputMode="decimal" maxLength={9} aria-label={`${k === "min" ? "Mínimo" : "Máximo"} en ${NOMBRE_PAIS[p]}`} value={rangos[p][k]} {...marca("limites")} onChange={(e) => { setRangos({ ...rangos, [p]: { ...rangos[p], [k]: e.target.value } }); setPropios({}); }} /></label>)}
            </div>
          )) : null}{falla("limites")}
        </fieldset>
      ) : null}

      {llevaOpciones(q.tipo) ? (
        <fieldset className="fm-grupo-campos"><legend>Opciones</legend>
          {inicial.opcionesFijas ? <><ul className="fm-lista">{todasLasOpciones(q).map((o) => <li key={o.id}>{o.texto}</li>)}</ul><p className="ayuda">{inicial.opcionesFijas}</p></> : fija ? <ul className="fm-lista">{todasLasOpciones(q).map((o) => <li key={o.id}>{o.texto}</li>)}</ul> : <>
            <label className="fm-check"><input type="checkbox" checked={porPais} onChange={(e) => pon({ opciones: e.target.checked ? Object.fromEntries(ORDEN_PAISES.map((p) => [p, opcionesEn(q, p)])) : opciones })} />Las opciones cambian según el país</label>
            {porPais ? <div role="group" aria-label="País de las opciones" className="p-pestanas">{ORDEN_PAISES.filter((p) => q.paises.includes(p)).map((p) => <button key={p} type="button" aria-pressed={p === pais} onClick={() => setPaisOpciones(p)}>{NOMBRE_PAIS[p]}</button>)}</div> : null}
            {opciones.map((o, i) => (
              <div key={i} className="fm-opcion"><input className="input input-sm" maxLength={150} aria-label={`Opción ${i + 1}`} value={o.texto} {...(o.texto.trim() ? {} : marca("opciones"))} onChange={(e) => ponOpciones(opciones.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))} />
                <button type="button" className="btn-ico" aria-label={`Subir la opción ${i + 1}`} title="Subir" disabled={!i} onClick={() => mueve(i, i - 1)}><ArrowUp /></button>
                <button type="button" className="btn-ico" aria-label={`Bajar la opción ${i + 1}`} title="Bajar" disabled={i === opciones.length - 1} onClick={() => mueve(i, i + 1)}><ArrowDown /></button>
                <button type="button" className="btn-ico" aria-label={`Quitar la opción ${i + 1}`} title="Quitar" onClick={() => ponOpciones(opciones.filter((_, j) => j !== i))}><X /></button></div>
            ))}{falla("opciones")}
            <button type="button" className="btn btn-texto fm-mas" onClick={() => ponOpciones([...opciones, { id: "", texto: "" }])}><Plus />Agregar opción</button>
            {respuestas ? <p className="ayuda">Si quitas una opción, quienes ya la eligieron conservan su respuesta. Corregir un texto lo cambia solo para quien responda después. Para una respuesta distinta, agrega otra opción.</p> : null}
          </>}
        </fieldset>
      ) : null}

      <fieldset className="fm-grupo-campos" disabled={Boolean(fija)}><legend>Países</legend>
        {ORDEN_PAISES.map((p) => <label key={p} className="fm-check"><input type="checkbox" checked={q.paises.includes(p)} onChange={(e) => pon({ paises: ORDEN_PAISES.filter((x) => (x === p ? e.target.checked : q.paises.includes(x))) })} />{NOMBRE_PAIS[p]}</label>)}{falla("paises")}
      </fieldset>

      <label className="campo"><span className="lbl">Cuándo se muestra</span>
        <select className="input input-sm" value={!q.si ? "" : q.si === "menor" ? "menor" : "resp"} disabled={Boolean(fija) || q.paso === "acudiente"} onChange={(e) => pon({ si: e.target.value === "menor" ? "menor" : e.target.value ? RESPUESTA : null })}>
          <option value="">Siempre</option><option value="menor">Solo a menores de edad</option><option value="resp">Según otra respuesta</option></select>{depende ? null : falla("si")}</label>
      {depende && !fija ? <div className="fm-depende">
        <label className="campo"><span className="lbl">Si en esta pregunta</span><select className="input input-sm" value={depende.campo} {...marca("si")} onChange={(e) => pon({ si: { campo: e.target.value, opcion: "" } })}>
          <option value="">Elige una pregunta</option>{candidatas.map((x) => <option key={x.id} value={x.id}>{x.texto}</option>)}</select></label>
        <label className="campo"><span className="lbl">la persona elige</span><select className="input input-sm" value={depende.opcion} disabled={!elegida} {...marca("si")} onChange={(e) => pon({ si: { ...depende, opcion: e.target.value } })}>
          <option value="">Elige una respuesta</option>{elegida ? todasLasOpciones(elegida).map((o) => <option key={o.id} value={o.id}>{o.texto}</option>) : null}</select></label>{falla("si")}
      </div> : null}
      <label className="fm-check"><input type="checkbox" checked={q.obligatoria} disabled={Boolean(fija)} onChange={(e) => pon({ obligatoria: e.target.checked })} />Es obligatoria</label>
    </Cajon>
  );
}

const quitaEspacios = (l: Op[]): Op[] => l.map((o) => ({ ...o, texto: o.texto.trim() }));
const recortar = (o: Campos["opciones"]): Campos["opciones"] => (Array.isArray(o) ? quitaEspacios(o) : Object.fromEntries(Object.entries(o).map(([p, l]) => [p, quitaEspacios(l)])));
