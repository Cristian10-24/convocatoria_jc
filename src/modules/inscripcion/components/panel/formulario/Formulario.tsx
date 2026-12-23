"use client";
// Pantalla «Formulario» (diseño aprobado, dic. 2026): las preguntas de la inscripción por paso. Todo cambio va a un borrador;
// el público lo ve solo al publicar. El orden cambia arrastrando la fila o desde el menú.
import { ArrowDown, ArrowUp, CircleCheck, CornerDownRight, Eye, EyeOff, GripVertical, ListChecks, Lock, Pencil, Plus, Send, Smartphone, SquarePen, Trash2, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { esPais, NOMBRE_PAIS } from "@/shared/config/paises";
import type { IdPaso } from "../../../config/tipos";
import type { VistaFormulario } from "../../../formulario/service";
import {
  condicionTexto, dependientes, llevaOpciones, NOMBRE_PASO, NOMBRE_TIPO, ORDEN_PAISES, paisesTexto, PASOS_FORM, porQueNoEliminar, porQueNoOcultar, TIPOS, todasLasOpciones,
  type AccionFormulario, type ErroresPregunta, type Pregunta,
} from "../../../formulario/modelo";
import BarraFiltros, { type GrupoFiltros, type ValoresFiltros } from "@/shared/ui/panel/BarraFiltros";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones, { type AccionMenu } from "@/shared/ui/panel/MenuAcciones";
import EditorPregunta, { preguntaNueva } from "./EditorPregunta";
import Publicar from "./Publicar";
import VistaPrevia from "./VistaPrevia";
import "./formulario.css";

type Respuesta = { status: number; aviso?: string; titulo?: string; mensaje?: string; errores?: ErroresPregunta };
async function enviar(version: number, cambio: AccionFormulario): Promise<Respuesta> {
  try {
    const res = await fetch("/api/admin/formulario", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version, cambio }), credentials: "same-origin" });
    return { ...((await res.json().catch(() => ({}))) as Omit<Respuesta, "status">), status: res.status };
  } catch {
    return { status: 0 };
  }
}
const fecha = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });
const llano = (t: string) => t.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");
const lista = (xs: readonly (readonly [string, string])[]) => xs.map(([id, nombre]) => ({ id, nombre }));
const FILTROS: GrupoFiltros[] = [{
  titulo: "Preguntas", campos: [
    { nombre: "pais", etiqueta: "País", tipo: "lista", opciones: lista(ORDEN_PAISES.map((p) => [p, NOMBRE_PAIS[p]])) },
    { nombre: "tipo", etiqueta: "Tipo", tipo: "lista", opciones: lista(TIPOS.map((t) => [t, NOMBRE_TIPO[t]])) },
    { nombre: "obligatoria", etiqueta: "Obligatoria", tipo: "lista", opciones: lista([["si", "Sí"], ["no", "No"]]) },
    { nombre: "estado", etiqueta: "Estado", tipo: "lista", opciones: lista([["cambio", "Con cambios sin publicar"], ["visible", "Visible"], ["oculta", "Oculta"]]) },
    { nombre: "criterio", etiqueta: "Criterio de la fase 1", tipo: "lista", opciones: lista([["si", "La usa un criterio"], ["no", "Sin criterio"]]) },
  ],
}];
type Dialogo = { que: "eliminar"; q: Pregunta } | { que: "descartar" } | { que: "aviso"; titulo: string; texto: string; ocultar?: Pregunta };

export default function Formulario({ vista }: { vista: VistaFormulario }) {
  const { preguntas, version, uso, diferencias } = vista;
  const router = useRouter();
  const [paso, setPaso] = useState<IdPaso>("personales");
  const [valores, setValores] = useState<ValoresFiltros>({});
  const [edicion, setEdicion] = useState<Pregunta | null>(null);
  const [panel, setPanel] = useState<"previa" | "publicar" | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [errores, setErrores] = useState<ErroresPregunta>({});
  const arrastrada = useRef("");
  const limpiar = () => { setAviso(""); setError(""); setErrores({}); };
  const abrir = (q: Pregunta) => { limpiar(); setEdicion(q); };
  const cerrarTodo = () => { setEdicion(null); setPanel(null); setDialogo(null); };

  async function guardar(cambio: AccionFormulario) {
    if (ocupado) return;
    limpiar();
    setOcupado(true);
    const r = await enviar(version, cambio);
    setOcupado(false);
    if (r.status === 200) {
      if ((cambio.accion === "agregar" || cambio.accion === "editar") && !Object.values(valores).some(Boolean)) setPaso(cambio.pregunta.paso);
      cerrarTodo();
      setAviso(r.aviso ?? "");
      router.refresh();
      return;
    }
    // Otra persona guardó antes: se cierra lo abierto, que partía de datos viejos, y se carga lo último.
    if (r.status === 409) { cerrarTodo(); router.refresh(); }
    if (r.titulo && r.mensaje) { setDialogo({ que: "aviso", titulo: r.titulo, texto: r.mensaje }); return; }
    setErrores(r.errores ?? {});
    setError(r.mensaje ?? (r.status === 401 ? "Tu sesión terminó. Vuelve a entrar." : r.status === 403 ? "Tu usuario no puede cambiar el formulario." : "No pudimos guardar el cambio. Revisa tu conexión e inténtalo otra vez."));
  }

  const buscando = Object.values(valores).some(Boolean), texto = llano(valores.q?.trim() ?? "");
  const dif = (id: string) => diferencias.find((d) => d.id === id)?.tipo;
  const pasa = (q: Pregunta) =>
    (!texto || llano([q.texto, q.vos, ...(llevaOpciones(q.tipo) ? todasLasOpciones(q).map((o) => o.texto) : [])].join(" ")).includes(texto)) &&
    (!valores.pais || (esPais(valores.pais) && q.paises.includes(valores.pais))) && (!valores.tipo || q.tipo === valores.tipo) &&
    (!valores.obligatoria || q.obligatoria === (valores.obligatoria === "si")) && (!valores.criterio || Boolean(uso.criterios[q.id]?.length) === (valores.criterio === "si")) &&
    (!valores.estado || (valores.estado === "cambio" ? Boolean(dif(q.id)) : q.oculta === (valores.estado === "oculta")));
  const delPaso = (p: IdPaso) => preguntas.filter((q) => q.paso === p);
  const grupos = buscando ? PASOS_FORM.map((p) => ({ paso: p as IdPaso, filas: delPaso(p).filter(pasa) })).filter((g) => g.filas.length) : [{ paso, filas: delPaso(paso) }];
  const total = grupos.reduce((n, g) => n + g.filas.length, 0);

  const mover = (id: string, puesto: number) => void guardar({ accion: "mover", id, puesto });
  function ocultar(q: Pregunta) {
    const no = porQueNoOcultar(q, uso);
    limpiar();
    if (no) setDialogo({ que: "aviso", ...no });
    else void guardar({ accion: "mostrar", id: q.id, visible: false });
  }
  function eliminar(q: Pregunta) {
    const no = porQueNoEliminar(q, uso);
    limpiar();
    setDialogo(no ? { que: "aviso", titulo: no.titulo, texto: no.texto, ...(no.ocultable ? { ocultar: q } : {}) } : { que: "eliminar", q });
  }
  function acciones(q: Pregunta): AccionMenu[] {
    const filas = delPaso(q.paso), i = filas.findIndex((x) => x.id === q.id);
    return [
      ...(!buscando && i > 0 ? [{ texto: "Subir", icono: <ArrowUp />, hacer: () => mover(q.id, i - 1) }] : []),
      ...(!buscando && i < filas.length - 1 ? [{ texto: "Bajar", icono: <ArrowDown />, hacer: () => mover(q.id, i + 1) }] : []),
      q.oculta ? { texto: "Mostrar otra vez", icono: <Eye />, hacer: () => void guardar({ accion: "mostrar", id: q.id, visible: true }) } : { texto: "Ocultar", icono: <EyeOff />, hacer: () => ocultar(q) },
      { texto: "Eliminar", icono: <Trash2 />, peligro: true, hacer: () => eliminar(q) },
    ];
  }

  function fila(q: Pregunta, i: number) {
    const mueve = !buscando && !q.bloqueada, d = dif(q.id), criterios = uso.criterios[q.id] ?? [];
    return (
      <tr key={q.id} className={q.oculta ? "fm-apagada" : undefined} draggable={mueve}
        onDragStart={(e) => { arrastrada.current = q.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", q.id); }}
        onDragOver={(e) => { if (arrastrada.current && mueve) e.preventDefault(); }}
        onDrop={(e) => { e.preventDefault(); const id = arrastrada.current; arrastrada.current = ""; if (id && id !== q.id) mover(id, i); }}
        onDragEnd={() => { arrastrada.current = ""; }}>
        <td className="tb-pri"><div className="fm-pregunta">
          {mueve ? <span className="fm-asa" title="Arrastra para mover"><GripVertical aria-hidden="true" /></span> : null}
          <div><b>{q.texto}</b>
            {q.si ? <span className="fm-cond"><CornerDownRight aria-hidden="true" />{condicionTexto(q, preguntas)}</span> : null}
            {d === "Nueva" || d === "Modificada" || q.oculta || d === "Visible otra vez" ? (
              <span className="fm-marcas">{d === "Nueva" ? <span className="chip mini c-si">Nueva</span> : d === "Modificada" ? <span className="chip mini c-info">Modificada</span> : d === "Visible otra vez" ? <span className="chip mini c-info">Visible otra vez</span> : null}
                {q.oculta ? <span className="chip mini c-no">Oculta</span> : null}</span>
            ) : null}
          </div></div></td>
        <td className="fm-tipo">{NOMBRE_TIPO[q.tipo]}</td>
        <td><span className="tb-et">Países: </span>{paisesTexto(q.paises)}</td>
        <td><span className="tb-et">Obligatoria: </span>{q.obligatoria ? "Sí" : "No"}</td>
        <td className={criterios.length ? undefined : "tb-nada"}>{criterios.length ? <span className="fm-criterio"><ListChecks aria-hidden="true" /><span><span className="tb-et">Criterio: </span>{criterios.join(", ")}</span></span> : null}</td>
        <td className="tb-fin"><span className="fm-acciones">
          {q.bloqueada ? <button type="button" className="btn-ico" aria-label={`Ver por qué «${q.texto}» no se edita`} title="No se edita aquí" onClick={() => setDialogo({ que: "aviso", titulo: "Esta pregunta no se edita aquí", texto: q.bloqueada! })}><Lock /></button>
            : <><button type="button" className="btn-ico" aria-label={`Editar «${q.texto}»`} title="Editar" onClick={() => abrir(q)}><Pencil /></button><MenuAcciones etiqueta={`Más acciones de «${q.texto}»`} acciones={acciones(q)} /></>}
        </span></td>
      </tr>
    );
  }

  const n = diferencias.length, publicada = vista.publicada ? fecha.format(vista.publicada.en) : "", hijas = dialogo?.que === "eliminar" ? dependientes(preguntas, dialogo.q.id) : [];
  return (
    <>
      <div className="t-cab"><div><h1>Formulario</h1><p>Las preguntas que responde cada persona al inscribirse.</p></div>
        <div className="fm-botones">
          <button type="button" className="btn btn-borde" onClick={() => { limpiar(); setPanel("previa"); }}><Smartphone />Vista previa</button>
          <button type="button" className="btn btn-primario" disabled={!n} onClick={() => { limpiar(); setPanel("publicar"); }}><Send />Publicar cambios</button>
        </div></div>

      {aviso ? (
        <div className="aviso-panel ok" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{aviso}</span></div>
          <button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={() => setAviso("")}><X /></button></div>
      ) : null}
      {error && !edicion && !panel && !dialogo ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      {n ? <div className="aviso-info" role="status"><SquarePen /><span><b>Borrador:</b> {n} {n === 1 ? "cambio" : "cambios"} sin publicar. El público sigue viendo {publicada ? `la versión del ${publicada}` : "el formulario actual"}.</span></div>
        : publicada ? <p className="ayuda">Última publicación: {publicada}, por {vista.publicada!.por}.</p> : null}

      <BarraFiltros grupos={FILTROS} valores={valores} alCambiar={setValores} busca={{ nombre: "q", placeholder: "Texto de la pregunta u opción" }} cuenta={buscando ? total : preguntas.length} unidad={["pregunta", "preguntas"]} />

      <section className="caja tb-caja" aria-label="Preguntas">
        {buscando ? null : <>
          <div className="fm-pasos" role="group" aria-label="Pasos del formulario">
            {PASOS_FORM.map((p) => <button key={p} type="button" aria-pressed={p === paso} onClick={() => setPaso(p)}>{NOMBRE_PASO[p]} <span>{delPaso(p).length}</span></button>)}
          </div>
          <label className="fm-paso-movil"><span className="lbl">Paso</span>
            <select className="input input-sm" value={paso} onChange={(e) => setPaso(e.target.value as IdPaso)}>{PASOS_FORM.map((p) => <option key={p} value={p}>{NOMBRE_PASO[p]} ({delPaso(p).length})</option>)}</select></label>
        </>}
        <div className="fm-cuenta"><span role="status">{buscando ? <b>{total} {total === 1 ? "pregunta" : "preguntas"}</b> : <><b>{NOMBRE_PASO[paso]}</b> · {total} {total === 1 ? "pregunta" : "preguntas"}</>}</span>
          <button type="button" className="btn btn-borde" onClick={() => abrir(preguntaNueva(paso))}><Plus />Agregar pregunta</button></div>
        {total ? (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de preguntas">
            <table className="tbl tb fm-tabla">
              <thead><tr><th scope="col">Pregunta</th><th scope="col">Tipo</th><th scope="col">Países</th><th scope="col">Obligatoria</th><th scope="col">Criterio</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
              {grupos.map((g) => (
                <tbody key={g.paso}>
                  {buscando ? <tr className="fm-grupo"><th scope="rowgroup" colSpan={6}>{NOMBRE_PASO[g.paso]}</th></tr> : null}
                  {g.filas.map(fila)}
                </tbody>
              ))}
            </table>
          </div>
        ) : <p className="fm-vacio">{buscando ? "Ninguna pregunta coincide. Prueba con otra palabra o quita filtros." : "Este paso no tiene preguntas: la persona sigue al próximo."}</p>}
        {!buscando && paso === "cierre" ? <p className="ayuda fm-pie">Después de este paso, la persona revisa sus respuestas y acepta la autorización de datos. Ese texto legal no se edita aquí.</p> : null}
      </section>

      {edicion ? <EditorPregunta key={edicion.id} inicial={edicion} lista={preguntas} uso={uso} abiertos={vista.abiertos} ocupado={ocupado} error={error} erroresServidor={errores} alGuardar={(a) => void guardar(a)} alCerrar={() => { limpiar(); setEdicion(null); }} /> : null}
      {panel === "previa" ? <VistaPrevia vista={vista} paso={paso} alCerrar={() => setPanel(null)} /> : null}
      {panel === "publicar" ? <Publicar vista={vista} ocupado={ocupado} error={dialogo ? "" : error} alPublicar={() => void guardar({ accion: "publicar" })} alDescartar={() => { limpiar(); setDialogo({ que: "descartar" }); }} alCerrar={() => { limpiar(); setPanel(null); }} /> : null}
      {dialogo?.que === "eliminar" ? (
        <Confirmacion titulo={`¿Eliminar «${dialogo.q.texto}»?`} boton="Eliminar" icono={<Trash2 />} peligro ocupado={ocupado} error={error} alCerrar={() => { limpiar(); setDialogo(null); }}
          texto={`Nadie la ha respondido. Saldrá del formulario cuando publiques.${hijas.length ? ` ${hijas.map((h) => `«${h.texto}»`).join(", ")} ${hijas.length === 1 ? "dependía" : "dependían"} de ella y se ${hijas.length === 1 ? "mostrará" : "mostrarán"} siempre.` : ""}`}
          alConfirmar={() => void guardar({ accion: "eliminar", id: dialogo.q.id })} />
      ) : dialogo?.que === "descartar" ? (
        <Confirmacion titulo="¿Descartar el borrador?" boton="Descartar" icono={<Trash2 />} peligro ocupado={ocupado} error={error} alCerrar={() => { limpiar(); setDialogo(null); }}
          texto={`Perderás ${n === 1 ? "el cambio" : `los ${n} cambios`} sin publicar, también los que hayan hecho otras personas. El formulario publicado queda igual.`}
          alConfirmar={() => void guardar({ accion: "descartar" })} />
      ) : dialogo?.que === "aviso" ? (
        <Confirmacion titulo={dialogo.titulo} texto={dialogo.texto} ocupado={ocupado} error={error} alCerrar={() => setDialogo(null)}
          {...(dialogo.ocultar ? { boton: "Ocultar", icono: <EyeOff />, alConfirmar: () => void guardar({ accion: "mostrar", id: dialogo.ocultar!.id, visible: false }) } : {})} />
      ) : null}
    </>
  );
}
