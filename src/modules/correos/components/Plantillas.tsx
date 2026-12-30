"use client";
// «Plantillas» (diseño aprobado, dic. 2026): el texto de cada correo, por fase.
import { CircleCheck, Info, LoaderCircle, Pencil, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { rango } from "@/shared/config/fases";
import { detalleGrupo, errorTexto, fraseRara, GRUPOS, NOMBRE_GRUPO, nombreGrupo, type Clave } from "@/shared/correos/plantillas";
import BarraFiltros, { type ValoresFiltros } from "@/shared/ui/panel/BarraFiltros";
import Cajon from "@/shared/ui/panel/Cajon";
import type { FilaPlantilla, GrupoFase } from "../service";
import { coincide } from "./buscar";
import EditorTexto from "./EditorTexto";
import { pedir } from "./peticion";
import VistaPrevia from "./VistaPrevia";
import "./correos.css";

export default function Plantillas({ fases, abrir }: { fases: GrupoFase<FilaPlantilla>[]; abrir?: string }) {
  const [filtros, setFiltros] = useState<ValoresFiltros>({}), [aviso, setAviso] = useState("");
  const todas = fases.flatMap((f) => f.filas);
  const [edita, setEdita] = useState<Clave | null>(todas.find((p) => p.clave === abrir)?.clave ?? null);
  const router = useRouter(), elegida = todas.find((p) => p.clave === edita);
  const vistas = fases.map((f) => ({ ...f, filas: f.filas.filter((p) => (!filtros.fase || f.id === filtros.fase) && (!filtros.grupo || p.grupo === filtros.grupo) && (!filtros.texto || (filtros.texto === "editado") === Boolean(p.editado)) && coincide(filtros.q, f.nombre, nombreGrupo(p.clave), detalleGrupo(p.clave), p.texto.asunto)) })).filter((f) => f.filas.length);
  const cuenta = vistas.reduce((t, f) => t + f.filas.length, 0);
  return (
    <>
      <div className="t-cab"><div><h1>Plantillas</h1><p>El texto de cada correo. Los iniciales son genéricos: edítalos antes de enviar.</p></div></div>
      {aviso ? <div className="aviso-panel ok" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{aviso}</span></div><button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={() => setAviso("")}><X /></button></div> : null}
      <BarraFiltros valores={filtros} alCambiar={setFiltros} cuenta={cuenta} unidad={["plantilla", "plantillas"]} busca={{ nombre: "q", placeholder: "Fase, grupo o asunto" }} grupos={[{ titulo: "Plantilla", campos: [
        { nombre: "fase", etiqueta: "Fase", tipo: "lista", opciones: fases.map((f) => ({ id: f.id, nombre: f.nombre })) },
        { nombre: "grupo", etiqueta: "Grupo", tipo: "lista", opciones: GRUPOS.map((g) => ({ id: g, nombre: NOMBRE_GRUPO[g] })) },
        { nombre: "texto", etiqueta: "Texto", tipo: "lista", opciones: [{ id: "generico", nombre: "Genérico" }, { id: "editado", nombre: "Editado" }] },
      ] }]} />
      <section className="caja tb-caja" aria-label="Plantillas por fase">
        {cuenta ? <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de plantillas"><table className="tbl tb">
          <thead><tr><th scope="col">Correo</th><th scope="col">Asunto</th><th scope="col">Texto</th><th scope="col">Último cambio</th><th scope="col"><span className="solo-lector">Editar</span></th></tr></thead>
          {vistas.map((f) => (
            <tbody key={f.id}>
              <tr className="co-fase"><th scope="rowgroup" colSpan={5}>{f.nombre}<span>{rango(f)}</span></th></tr>
              {f.filas.map((p) => (
                <tr key={p.clave}>
                  <td className="tb-pri"><b>{nombreGrupo(p.clave)}</b></td><td>{p.texto.asunto}</td>
                  <td><span className={p.editado ? "chip c-si" : "chip c-no"}>{p.editado ? "Texto editado" : "Texto genérico"}</span></td>
                  <td><div className="sub-celda"><span className="tb-et">Último cambio: </span>{p.editado ? `${p.editado.en}, por ${p.editado.por}` : "Sin cambios"}</div></td>
                  <td className="tb-fin"><button type="button" className="btn-ico" aria-label={`Editar la plantilla de ${p.nombre}`} title="Editar" onClick={() => { setAviso(""); setEdita(p.clave); }}><Pencil /></button></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table></div> : <p className="tb-vacio">Ninguna plantilla coincide. Prueba con otra palabra o quita los filtros.</p>}
      </section>
      {elegida ? <EditarPlantilla key={`${elegida.clave}-${elegida.version}`} p={elegida} alCerrar={() => setEdita(null)} alGuardar={(t) => { setAviso(t); setEdita(null); router.refresh(); }} /> : null}
    </>
  );
}

export function EditarPlantilla({ p, alCerrar, alGuardar }: { p: FilaPlantilla; alCerrar: () => void; alGuardar: (aviso: string) => void }) {
  const [texto, setTexto] = useState(p.texto), [ocupado, setOcupado] = useState(false), [error, setError] = useState("");
  const dice = fraseRara(p.clave, texto);
  async function guardar() {
    setOcupado(true); setError("");
    const r = await pedir<{ aviso: string }>("plantilla", { clave: p.clave, version: p.version, texto });
    setOcupado(false);
    if (r.ok) alGuardar(r.datos.aviso); else setError(r.mensaje);
  }
  return (
    <Cajon abierto alCerrar={alCerrar} clase="co-cajon" etiquetaCerrar="Cerrar sin guardar" titulo={<><h2>Editar plantilla</h2><span className="sub-celda">{p.nombre}</span></>}
      pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={alCerrar}>Cancelar</button>
        <button type="button" className="btn btn-primario" disabled={ocupado || Boolean(errorTexto(p.clave, texto))} onClick={() => void guardar()}>{ocupado ? <LoaderCircle className="giro" /> : <Save />}{ocupado ? "Guardando…" : "Guardar plantilla"}</button></>}>
      {error ? <div className="aviso-err" role="alert"><Info /><span>{error}</span></div> : null}
      {p.salio !== "no" ? <div className="aviso-info"><Info /><span>{p.salio === "en_curso" ? "Este envío ya empezó. Los cambios no afectan los correos que faltan: usan el texto que se probó." : "Este correo ya se envió. Los cambios solo valen para quienes lo reciban desde ahora."}</span></div> : null}
      {dice ? <div className="d-alerta" role="status"><Info /><div><b>El texto dice «{dice}»</b><br />Revisa que sea lo correcto para: {detalleGrupo(p.clave).toLowerCase()}.</div></div> : null}
      <EditorTexto clave={p.clave} texto={texto} alCambiar={setTexto} ocupado={ocupado} />
      <VistaPrevia clave={p.clave} texto={texto} fecha={p.fecha} />
    </Cajon>
  );
}
