"use client";
// Pantalla «Fases» (diseño aprobado, dic. 2026): el camino de cada persona, con fechas, orden y estado. El orden cambia
// arrastrando la fila o desde el menú. Todo se calcula con la hora del servidor.
import { ArrowDown, ArrowUp, CalendarPlus, ChevronRight, CircleCheck, Eye, EyeOff, GripVertical, Lock, Pencil, Plus, SquarePen, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { esPropia, estadoFase, puedeMover, rango, sePuedeAmpliar, tipoDe, yaEmpezo, type AccionFase, type ErroresFase, type EstadoFase, type Fase } from "@/shared/config/fases";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones, { type AccionMenu } from "@/shared/ui/panel/MenuAcciones";
import type { VistaFases } from "../service";
import EditorFase, { FASE_NUEVA } from "./EditorFase";
import "./fases.css";

const ESTADOS: Record<EstadoFase, [nombre: string, clase: string]> = {
  desactivada: ["Desactivada", "c-no"], sin_fechas: ["Sin fechas", "c-alerta"], programada: ["Programada", "c-info"], en_curso: ["En curso", "c-si"], terminada: ["Terminada", "c-no"],
};
type Respuesta = { status: number; aviso?: string; mensaje?: string; errores?: ErroresFase };
async function enviar(version: number, cambio: AccionFase): Promise<Respuesta> {
  try {
    const res = await fetch("/api/admin/fases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version, cambio }), credentials: "same-origin" });
    return { ...((await res.json().catch(() => ({}))) as Omit<Respuesta, "status">), status: res.status };
  } catch {
    return { status: 0 };
  }
}

export default function Fases({ vista }: { vista: VistaFases }) {
  const { fases, version, ahora } = vista;
  const router = useRouter();
  const [edicion, setEdicion] = useState<Fase | null>(null);
  const [desactivar, setDesactivar] = useState<Fase | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [errores, setErrores] = useState<ErroresFase>({});
  const arrastrada = useRef("");
  const limpiar = () => { setAviso(""); setError(""); setErrores({}); };
  const abrir = (f: Fase) => { limpiar(); setEdicion(f); };

  async function guardar(cambio: AccionFase) {
    if (ocupado) return;
    limpiar();
    setOcupado(true);
    const r = await enviar(version, cambio);
    setOcupado(false);
    if (r.status === 200) {
      setEdicion(null);
      setDesactivar(null);
      setAviso(r.aviso ?? "");
      router.refresh();
      return;
    }
    // Otra persona guardó antes: se cierra lo abierto, que partía de datos viejos, y se carga lo último.
    if (r.status === 409) { setEdicion(null); setDesactivar(null); router.refresh(); }
    setErrores(r.errores ?? {});
    setError(r.errores && Object.keys(r.errores).length && !r.mensaje ? "Revisa los datos marcados." : r.mensaje ?? (r.status === 401 ? "Tu sesión terminó. Vuelve a entrar." : r.status === 403 ? "Tu usuario no puede cambiar las fases." : "No pudimos guardar el cambio. Revisa tu conexión e inténtalo otra vez."));
  }

  const mover = (id: string, puesto: number) => {
    const i = fases.findIndex((f) => f.id === id);
    if (i !== puesto && puedeMover(fases, i, puesto, ahora)) void guardar({ accion: "mover", id, puesto });
    else if (i !== puesto) { limpiar(); setError("Esa fase no se puede mover ahí."); }
  };
  const acciones = (f: Fase, i: number): AccionMenu[] => [
    ...(puedeMover(fases, i, i - 1, ahora) ? [{ texto: "Subir", icono: <ArrowUp />, hacer: () => mover(f.id, i - 1) }] : []),
    ...(puedeMover(fases, i, i + 1, ahora) ? [{ texto: "Bajar", icono: <ArrowDown />, hacer: () => mover(f.id, i + 1) }] : []),
    ...(!f.activa ? [{ texto: "Activar", icono: <Eye />, hacer: () => void guardar({ accion: "activar", id: f.id, activa: true }) }]
      : esPropia(f.id) ? [] : [{ texto: "Desactivar", icono: <EyeOff />, peligro: true, hacer: () => { limpiar(); setDesactivar(f); } }]),
  ];

  let dialogo = null;
  if (desactivar) {
    const activas = fases.filter((f) => f.activa), i = activas.findIndex((f) => f.id === desactivar.id);
    const antes = activas[i - 1]?.nombre ?? "Inscripción", despues = activas[i + 1]?.nombre;
    dialogo = (
      <Confirmacion titulo={`¿Desactivar «${desactivar.nombre}»?`} boton="Desactivar" icono={<EyeOff />} peligro ocupado={ocupado} error={error} alCerrar={() => { limpiar(); setDesactivar(null); }}
        texto={`${despues ? `Quienes pasen «${antes}» seguirán directo a «${despues}».` : `El proceso terminará en «${antes}».`} Guardamos su configuración y puedes activarla otra vez.`}
        alConfirmar={() => void guardar({ accion: "activar", id: desactivar.id, activa: false })} />
    );
  }

  return (
    <>
      <div className="t-cab"><div><h1>Fases</h1><p>El camino de cada persona, de la inscripción al contrato.</p></div>
        <button type="button" className="btn btn-primario" onClick={() => abrir(FASE_NUEVA)}><Plus />Agregar fase</button></div>

      {aviso ? (
        <div className="aviso-panel ok" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{aviso}</span></div>
          <button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={() => setAviso("")}><X /></button></div>
      ) : null}
      {error && !edicion && !desactivar ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      {vista.revisar.length ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>Revisa las fechas</b><ul>{vista.revisar.map((t) => <li key={t}>{t}</li>)}</ul></div></div> : null}

      <section className="caja tb-caja" aria-label="Lista de fases">
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de fases">
          <table className="tbl tb fs-tabla">
            <thead><tr>
              <th scope="col">Orden</th><th scope="col">Fase</th><th scope="col">Tipo</th><th scope="col">Fechas</th><th scope="col">Qué se necesita para pasar</th><th scope="col">Estado</th>
              <th scope="col"><span className="solo-lector">Acciones</span></th>
            </tr></thead>
            <tbody>
              <tr>
                <td className="tb-nada"><span className="fs-orden fs-fija"><SquarePen /></span></td>
                <td className="tb-pri"><b>Inscripción</b></td><td>Formulario</td><td>Según cada país</td><td className="fs-pasa">Enviar el formulario completo.</td>
                <td><span className="chip c-info">Por país</span></td>
                <td className="tb-fin"><Link className="btn-ico" href="/admin/paises" aria-label="Ir a Países y fechas" title="Se controla en Países y fechas"><ChevronRight /></Link></td>
              </tr>
              {fases.map((f, i) => {
                const [estado, clase] = ESTADOS[estadoFase(f, ahora)], fija = yaEmpezo(f, ahora), menu = acciones(f, i);
                return (
                  <tr key={f.id} className={f.activa ? undefined : "fs-apagada"} draggable={!fija}
                    onDragStart={(e) => { arrastrada.current = f.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", f.id); }}
                    onDragOver={(e) => { if (arrastrada.current && !fija) e.preventDefault(); }}
                    onDrop={(e) => { e.preventDefault(); const id = arrastrada.current; arrastrada.current = ""; if (id && id !== f.id) mover(id, i); }}
                    onDragEnd={() => { arrastrada.current = ""; }}>
                    <td className="tb-nada"><span className="fs-orden">{fija ? <span className="fs-hueco" /> : <span className="fs-asa" title="Arrastra para mover"><GripVertical aria-hidden="true" /></span>}<span className="fs-num">{i + 1}</span></span></td>
                    <td className="tb-pri"><span className="tb-et">{i + 1}. </span><b>{f.nombre}</b></td>
                    <td>{tipoDe(f)}</td>
                    <td className="fs-rango">{rango(f)}</td>
                    <td className="fs-pasa"><span className="tb-et">Para pasar: </span>{f.pasa}</td>
                    <td><span className={`chip ${clase}`}>{estado}</span></td>
                    <td className="tb-fin"><span className="fs-acciones">
                      {fija ? sePuedeAmpliar(fases, f.id, ahora)
                        ? <button type="button" className="btn-ico" aria-label={`Ampliar la fecha de ${f.nombre}`} title="Ampliar fecha" onClick={() => abrir(f)}><CalendarPlus /></button>
                        : <button type="button" className="btn-ico" aria-label={`Ver por qué ${f.nombre} está bloqueada`} title="Fase bloqueada" onClick={() => abrir(f)}><Lock /></button>
                        : <><button type="button" className="btn-ico" aria-label={`Editar ${f.nombre}`} title="Editar" onClick={() => abrir(f)}><Pencil /></button>
                          {menu.length ? <MenuAcciones etiqueta={`Más acciones de ${f.nombre}`} acciones={menu} /> : <span className="fs-boton" />}</>}
                    </span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {edicion ? <EditorFase key={edicion.id} inicial={edicion} fases={fases} ahora={ahora} ocupado={ocupado} error={Object.keys(errores).length ? "" : error} erroresServidor={errores} alGuardar={(a) => void guardar(a)} alCerrar={() => { setError(""); setErrores({}); setEdicion(null); }} /> : null}
      {dialogo}
    </>
  );
}
