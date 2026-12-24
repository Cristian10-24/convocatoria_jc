"use client";
// Paso 1 de la fase 1: los criterios, el puntaje mínimo y el estimado por ciudad.
import { Eye, EyeOff, Info, ListChecks, LoaderCircle, Pencil, Plus, Save, Trash2, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NOMBRE_PAIS, PAISES } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { cuantas, formatoNumero, MAX_CRITERIOS } from "../fase1/config";
import { avisosCriterio, maximoPosible, minimoInalcanzable, textoCondicion, textoQuienesPasan, type Ajustes, type Criterio } from "../fase1/criterios";
import type { VistaFase1 } from "../fase1/service";
import EditarCriterio, { criterioNuevo } from "./EditarCriterio";
import { enviarJson } from "./peticiones";

const n = (x: number) => formatoNumero.format(x);

export default function CriteriosFase1({ vista, puede }: { vista: VistaFase1; puede: boolean }) {
  const router = useRouter();
  const { ajustes: a, preguntas, lugares } = vista;
  const [edita, setEdita] = useState<Criterio | null>(null);
  const [borra, setBorra] = useState<Criterio | null>(null);
  const [corte, setCorte] = useState<{ minimo: string; estimado: Record<string, string> } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const maximo = maximoPosible(a.criterios), estimado = lugares.reduce((t, l) => t + (a.estimado[l.id] ?? 0), 0);

  // Al guardar, la página trae la revisión nueva y este componente empieza de cero, sin paneles abiertos.
  async function guardar(cambios: Partial<Ajustes>) {
    setOcupado(true);
    setError("");
    const mensaje = await enviarJson("/api/admin/seleccion/fase-1/criterios", "PUT", { revision: vista.revision, ajustes: { ...a, ...cambios } });
    if (mensaje) { setError(mensaje); setOcupado(false); } else router.refresh();
  }
  const guardarCriterio = (k: Criterio) => {
    if (k.id !== "k0") return guardar({ criterios: a.criterios.map((x) => (x.id === k.id ? k : x)) });
    return guardar({ criterios: [...a.criterios, { ...k, id: `k${Math.max(0, ...a.criterios.map((x) => Number(x.id.slice(1)))) + 1}` }] });
  };
  function guardarCorte() {
    if (!corte) return;
    const minimo = Number(corte.minimo) || 0;
    if (maximo && minimo > maximo) return setError(`El máximo posible es ${n(maximo)} puntos.`);
    void guardar({ minimo: maximo ? minimo : a.minimo, estimado: Object.fromEntries(Object.entries(corte.estimado).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])) });
  }
  const abrir = (k: Criterio) => { setError(""); setEdita(k); };
  const nuevo = (g: Criterio["grupo"]) => (puede && a.criterios.length < MAX_CRITERIOS ? <button type="button" className="btn btn-borde f1-edita" onClick={() => abrir(criterioNuevo(g))}><Plus />Agregar criterio</button> : null);

  const tabla = (grupo: Criterio["grupo"], titulo: string, ayuda: string, vacio: string) => {
    const lista = a.criterios.filter((k) => k.grupo === grupo), suma = grupo === "suma";
    return (
      <section className="caja tb-caja" aria-label={titulo}>
        <div className="se-cab"><div><h2 className="h-caja">{titulo}</h2><p className="ayuda">{ayuda}</p></div>{nuevo(grupo)}</div>
        {!lista.length ? <p className="se-nota">{vacio}</p> : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label={`Criterios: ${titulo}`}>
            <table className="tbl tb">
              <thead><tr><th scope="col">Criterio</th><th scope="col">Condición</th>{suma ? <th scope="col" className="num">Puntos</th> : null}<th scope="col">Estado</th>{puede ? <th scope="col"><span className="solo-lector">Acciones</span></th> : null}</tr></thead>
              <tbody>{lista.map((k) => {
                const q = preguntas.find((x) => x.id === k.pregunta), avisos = avisosCriterio(q, k);
                return (
                  <tr key={k.id} className={k.activo ? undefined : "f1-apagado"}>
                    <td className="tb-pri"><b>{k.nombre}</b><span className="sub-celda">{q?.texto ?? "La pregunta ya no existe"}</span></td>
                    <td>{textoCondicion(k, q)}{avisos.map((t) => <span key={t} className="f1-falta"><TriangleAlert />{t}</span>)}</td>
                    {suma ? <td className="num"><span className="tb-et">Puntos: </span>{k.condicion.tipo === "proporcion" ? `Hasta ${n(k.puntos)}` : n(k.puntos)}</td> : null}
                    <td><span className={k.activo ? "chip c-si" : "chip c-no"}>{k.activo ? "Activo" : "Apagado"}</span></td>
                    {puede ? <td className="tb-fin"><span className="f1-fin f1-edita">
                      <button type="button" className="btn-ico" aria-label={`Editar «${k.nombre}»`} title="Editar" onClick={() => abrir(k)}><Pencil /></button>
                      <MenuAcciones etiqueta={`Más acciones de «${k.nombre}»`} acciones={[
                        { texto: k.activo ? "Apagar" : "Encender", icono: k.activo ? <EyeOff /> : <Eye />, hacer: () => void guardar({ criterios: a.criterios.map((x) => (x.id === k.id ? { ...x, activo: !x.activo } : x)) }) },
                        { texto: "Eliminar", icono: <Trash2 />, peligro: true, hacer: () => { setError(""); setBorra(k); } },
                      ]} /></span></td> : null}
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </section>
    );
  };

  return (
    <>
      {error && !edita && !corte && !borra ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      {!a.criterios.length ? (
        <section className="caja"><div className="estado"><ListChecks /><h2 className="h-caja">Todavía no hay criterios</h2>
          <p className="t-vacio">Un criterio une una pregunta del formulario con una condición. Empieza por lo que toda persona debe cumplir.</p>{nuevo("debe")}</div></section>
      ) : (
        <>
          {tabla("debe", "Debe cumplir", "Quien no cumple uno de estos criterios, sale.", "Nadie sale por un criterio: todavía no hay ninguno obligatorio.")}
          {tabla("suma", "Puntaje para pasar a la fase 2", `Opcional.${maximo ? ` Hasta ${n(maximo)} puntos.` : ""} Los puntos adicionales no cuentan aquí: se suman en la selección final, después de la entrevista.`, "Sin puntaje: pasa quien cumple todo.")}
          <section className="caja se-caja" aria-label="Quiénes pasan">
            <div className="f1-corte"><div><h2 className="h-caja">Quiénes pasan</h2><p>{textoQuienesPasan(a)}</p>
              <p className="ayuda">{estimado ? `Estimado: ${cuantas(estimado)} entre todas las ciudades. Es una referencia: nadie sale por superarlo.` : "Sin estimado por ciudad."}</p></div>
              {puede ? <button type="button" className="btn-ico f1-edita" aria-label="Editar quiénes pasan" title="Editar quiénes pasan" onClick={() => { setError(""); setCorte({ minimo: a.minimo ? String(a.minimo) : "", estimado: Object.fromEntries(lugares.map((l) => [l.id, String(a.estimado[l.id] ?? "")])) }); }}><Pencil /></button> : null}</div>
            {minimoInalcanzable(a) ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>Nadie puede llegar al puntaje mínimo</b><p className="se-p">El mínimo es {n(a.minimo)} y solo se pueden sumar {n(maximo)} puntos. Cámbialo antes de simular.</p></div></div> : null}
          </section>
          <p className="se-suave f1-linea">Versión {vista.version} de los criterios.</p>
        </>
      )}
      <div className="aviso-info"><Info /><span>El género y las poblaciones no están aquí: son puntos adicionales de la selección final. Quien no respondió la pregunta no cumple el criterio. Ese motivo queda a la vista para revisarlo a mano.</span></div>

      {edita ? <EditarCriterio inicial={edita} preguntas={preguntas} ocupado={ocupado} error={error} alCerrar={() => { setEdita(null); setError(""); }} alGuardar={(k) => void guardarCriterio(k)} /> : null}
      {borra ? <Confirmacion titulo={`¿Eliminar «${borra.nombre}»?`} texto="Deja de contar en la próxima simulación. Si solo quieres probar sin él, puedes apagarlo." boton="Eliminar criterio" icono={<Trash2 />} peligro ocupado={ocupado} error={error || undefined}
        alConfirmar={() => void guardar({ criterios: a.criterios.filter((x) => x.id !== borra.id) })} alCerrar={() => { setBorra(null); setError(""); }} /> : null}
      <Cajon abierto={Boolean(corte)} alCerrar={() => { setCorte(null); setError(""); }} titulo={<h2>Quiénes pasan</h2>} etiquetaCerrar="Cerrar sin guardar" clase="cajon-lista"
        pie={<><button type="button" className="btn btn-borde" onClick={() => { setCorte(null); setError(""); }}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado} onClick={guardarCorte}>{ocupado ? <LoaderCircle className="giro" /> : <Save />}Guardar</button></>}>
        {corte ? <>
          {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
          {maximo ? <label className="campo"><span className="lbl">Puntaje mínimo <span className="opcional">(opcional)</span></span>
            <input className="input input-sm f1-numero" inputMode="numeric" value={corte.minimo} onChange={(e) => { setError(""); setCorte({ ...corte, minimo: e.target.value.replace(/\D/g, "").slice(0, 5) }); }} />
            <span className="ayuda">El máximo posible es {n(maximo)} puntos. Déjalo vacío para no usar un mínimo.</span></label>
            : <div className="aviso-info"><Info /><span>Agrega criterios que sumen puntos para usar un puntaje mínimo.</span></div>}
          <fieldset className="se-campo"><legend>Estimado por ciudad <span className="opcional">(opcional)</span></legend>
            <p className="ayuda">Cuántas personas esperas en cada ciudad. Sirve para comparar en la simulación. Si más personas cumplen, pasan todas.</p>
            {PAISES.filter((p) => lugares.some((l) => l.pais === p)).map((p) => (
              <div key={p} className="f1-estimado"><h3><Bandera pais={p} />{NOMBRE_PAIS[p]}</h3>
                {lugares.filter((l) => l.pais === p).map((l) => (
                  <label key={l.id}><span>{l.nombre}</span><input className="input input-sm" inputMode="numeric" aria-label={`Estimado de personas en ${l.nombre}, ${NOMBRE_PAIS[p]}`} value={corte.estimado[l.id] ?? ""}
                    onChange={(e) => setCorte({ ...corte, estimado: { ...corte.estimado, [l.id]: e.target.value.replace(/\D/g, "").slice(0, 5) } })} /></label>
                ))}</div>
            ))}</fieldset>
          <div className="se-fila"><span>Total estimado</span><b>{cuantas(Object.values(corte.estimado).reduce((t, v) => t + (Number(v) || 0), 0))}</b></div>
        </> : null}
      </Cajon>
    </>
  );
}
