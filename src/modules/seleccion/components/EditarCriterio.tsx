"use client";
// Panel para agregar o editar un criterio de la fase 1.
import { LoaderCircle, Lock, Plus, Save, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { listaPaises } from "@/shared/config/calendario";
import Cajon from "@/shared/ui/panel/Cajon";
import { avisosCriterio, erroresCriterio, type Criterio, type ErrorCriterio, type Pregunta } from "../fase1/criterios";

/** «k0»: todavía no existe. Su identificador se asigna al guardar. */
export const criterioNuevo = (grupo: Criterio["grupo"]): Criterio => ({ id: "k0", grupo, pregunta: "", nombre: "", condicion: { tipo: "opciones", opciones: [] }, puntos: grupo === "suma" ? 10 : 0, activo: true });

function condicionInicial(q: Pregunta | undefined, grupo: Criterio["grupo"]): Criterio["condicion"] {
  if (q?.tipo === "edad") return { tipo: "max", valor: 0 };
  if (q?.tipo === "nota") return grupo === "suma" ? { tipo: "proporcion" } : { tipo: "min", valor: 0 };
  return { tipo: "opciones", opciones: [] };
}
/** Los ingresos se preguntan distinto en Panamá: sus respuestas van en un grupo aparte y las de todos, al final.
 * Si la misma respuesta se redacta distinto en un país, aquí basta con una de las dos. */
function gruposDe(q: Pregunta): { titulo: string; opciones: Pregunta["opciones"] }[] {
  if (q.id !== "ingresos") return [{ titulo: "", opciones: q.opciones }];
  const grupos = new Map<string, Pregunta["opciones"]>();
  for (const o of q.opciones) {
    const titulo = o.paises && o.paises.length < q.paises.length ? listaPaises(o.paises) : "", etiqueta = titulo ? o.etiqueta.replace(` (${titulo})`, "").split(" / ")[0]! : o.etiqueta;
    grupos.set(titulo, [...(grupos.get(titulo) ?? []), { ...o, etiqueta }]);
  }
  return [...grupos].map(([titulo, opciones]) => ({ titulo, opciones })).sort((x, y) => Number(!x.titulo) - Number(!y.titulo));
}
const digitos = (v: string, largo: number) => Number(v.replace(/\D/g, "").slice(0, largo));

type Props = { inicial: Criterio; preguntas: Pregunta[]; ocupado: boolean; error: string; alCerrar: () => void; alGuardar: (k: Criterio) => void };
export default function EditarCriterio({ inicial, preguntas, ocupado, error, alCerrar, alGuardar }: Props) {
  const id = useId();
  const [k, setK] = useState(inicial);
  const [errores, setErrores] = useState<ErrorCriterio>({});
  const q = preguntas.find((x) => x.id === k.pregunta), c = k.condicion, suma = k.grupo === "suma", nuevo = k.id === "k0", avisos = avisosCriterio(q, k);
  const pon = (x: Partial<Criterio>) => { setK({ ...k, ...x }); setErrores({}); };
  function elegir(pregunta: string) {
    const nueva = preguntas.find((x) => x.id === pregunta), grupo = nueva?.sensible ? "debe" : k.grupo;
    pon({ pregunta, grupo, puntos: grupo === "debe" ? 0 : k.puntos, condicion: condicionInicial(nueva, grupo) });
  }
  function guardar() {
    const e = erroresCriterio(k, preguntas);
    if (!k.nombre.trim()) e.nombre = "Escribe un nombre corto.";
    setErrores(e);
    if (!Object.keys(e).length) alGuardar({ ...k, nombre: k.nombre.trim() });
  }
  const falla = (campo: keyof ErrorCriterio) => (errores[campo] ? <span className="err" id={`${id}-${campo}`} role="alert">{errores[campo]}</span> : null);
  const marca = (campo: keyof ErrorCriterio) => (errores[campo] ? { "aria-invalid": true, "aria-describedby": `${id}-${campo}` } : {});
  return (
    <Cajon abierto alCerrar={alCerrar} titulo={<h2>{nuevo ? "Agregar criterio" : "Editar criterio"}</h2>} etiquetaCerrar="Cerrar sin guardar" clase="cajon-lista"
      pie={<><button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado} onClick={guardar}>{ocupado ? <LoaderCircle className="giro" /> : nuevo ? <Plus /> : <Save />}{nuevo ? "Agregar criterio" : "Guardar criterio"}</button></>}>
      {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      <label className="campo"><span className="lbl">Pregunta del formulario</span>
        <select className="input input-sm" value={k.pregunta} {...marca("pregunta")} onChange={(e) => elegir(e.target.value)}>
          <option value="">Elige una pregunta</option>{preguntas.map((x) => <option key={x.id} value={x.id}>{x.texto}</option>)}</select>{falla("pregunta")}</label>
      <label className="campo"><span className="lbl">Nombre corto</span><input className="input input-sm" maxLength={60} value={k.nombre} {...marca("nombre")} onChange={(e) => pon({ nombre: e.target.value })} />
        <span className="ayuda">Así aparece en los motivos y en el detalle de cada persona.</span>{falla("nombre")}</label>
      {q?.sensible ? null : <label className="campo"><span className="lbl">Para qué sirve</span>
        <select className="input input-sm" value={k.grupo} onChange={(e) => { const grupo = e.target.value as Criterio["grupo"]; pon({ grupo, puntos: grupo === "suma" ? k.puntos || 10 : 0, condicion: grupo === "debe" && c.tipo === "proporcion" ? { tipo: "min", valor: 0 } : c }); }}>
          <option value="debe">Debe cumplir: quien no cumple, sale</option><option value="suma">Suma puntos para pasar a la fase 2</option></select></label>}
      {q && c.tipo === "opciones" ? (
        <fieldset className="se-campo" {...marca("condicion")}><legend>Cumple si respondió</legend>
          {gruposDe(q).map((g) => (
            <div key={g.titulo} className="f1-grupo">
              {g.titulo ? <p className="lbl">{g.titulo}</p> : null}
              <div className="se-opciones">{g.opciones.map((o) => { const si = c.opciones.includes(o.id); return (
                <label key={o.id} className={si ? "se-opcion elegida" : "se-opcion"}><input type="checkbox" checked={si} onChange={() => pon({ condicion: { tipo: "opciones", opciones: si ? c.opciones.filter((x) => x !== o.id) : [...c.opciones, o.id] } })} /><span>{o.etiqueta}</span></label>); })}</div>
            </div>
          ))}
          {falla("condicion")}</fieldset>
      ) : null}
      {avisos.map((t) => <div key={t} className="d-alerta" role="note"><TriangleAlert /><span>{t}</span></div>)}
      {q?.sensible ? <div className="aviso-info"><Lock /><span>Es un dato sensible: no suma puntos. Quien no puede verlo sabrá que la persona no cumplió un criterio reservado, sin saber cuál.</span></div> : null}
      {q && c.tipo !== "opciones" ? (
        <>
          <label className="campo"><span className="lbl">Condición</span>
            <select className="input input-sm" value={c.tipo} onChange={(e) => { const tipo = e.target.value as "min" | "max" | "proporcion"; pon({ condicion: tipo === "proporcion" ? { tipo } : { tipo, valor: c.tipo === "proporcion" ? 0 : c.valor } }); }}>
              {q.tipo === "nota" && suma ? <option value="proporcion">Puntos en proporción a la nota</option> : null}
              {q.tipo === "edad" ? <><option value="max">Edad máxima</option><option value="min">Edad mínima</option></> : <><option value="min">Desde este valor</option><option value="max">Hasta este valor</option></>}
            </select></label>
          {c.tipo !== "proporcion" ? <label className="campo"><span className="lbl">{q.tipo === "edad" ? "Años" : "Nota, de 0 a 100"}</span>
            <input className="input input-sm f1-numero" inputMode="numeric" value={c.valor || ""} {...marca("condicion")} onChange={(e) => pon({ condicion: { tipo: c.tipo, valor: digitos(e.target.value, 3) } })} />{falla("condicion")}</label> : null}
          <p className="ayuda">{q.tipo === "edad" ? "Años cumplidos el día en que empieza la fase." : "Cada país usa su propia escala. La convertimos a una de 0 a 100 para comparar."}</p>
        </>
      ) : null}
      {suma ? <label className="campo"><span className="lbl">Puntos</span><input className="input input-sm f1-numero" inputMode="numeric" value={k.puntos || ""} {...marca("puntos")} onChange={(e) => pon({ puntos: digitos(e.target.value, 3) })} />
        <span className="ayuda">{c.tipo === "proporcion" ? "Con 100 recibe todos los puntos; con 50, la mitad." : "Quien cumple recibe todos los puntos."}</span>{falla("puntos")}</label> : null}
    </Cajon>
  );
}
