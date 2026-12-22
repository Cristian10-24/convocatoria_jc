"use client";
// Pantalla «Países y fechas» (diseño aprobado, dic. 2026): lista de países con su estado y fechas, historial, edición en
// el panel lateral y confirmación antes de guardar. Todo se calcula con la hora del servidor, no con la del equipo.
import { ArrowRight, CircleCheck, Clock, Lock, Pause, Pencil, Play, RotateCw, Save, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { aLocal, erroresDe, faseDe, fechaHora, listaPaises, normalizar, proximoCambio, type CampoFecha, type Programacion } from "@/shared/config/calendario";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones, { type AccionMenu } from "@/shared/ui/panel/MenuAcciones";
import type { Conflicto, VistaPais, VistaPaises } from "../service";
import { EFECTO, FASES, filasDeCambio, modoParaEditar } from "../textos";
import EditorPais from "./EditorPais";
import "./paises.css";

type Edicion = { pais: PaisSlug; version: number; actual: Programacion; borrador: Programacion; conflicto?: Conflicto };
type Pendiente = { pais: PaisSlug; version: number; antes: Programacion; nueva: Programacion; escrito: string };
type Respuesta = { status: number; ok?: boolean; errores?: Record<string, string>; actual?: Conflicto };

async function guardar(pais: PaisSlug, version: number, p: Programacion): Promise<Respuesta> {
  try {
    const res = await fetch(`/api/admin/paises/${pais}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...p, version }), credentials: "same-origin" });
    return { ...((await res.json().catch(() => ({}))) as Omit<Respuesta, "status">), status: res.status };
  } catch {
    return { status: 0 };
  }
}

const VERBO: Record<CampoFecha, [uno: string, varios: string]> = { abre: ["Abre", "Abren"], cierra: ["Cierra", "Cierran"], prorroga: ["Termina la prórroga de", "Termina la prórroga de"] };

/** "15 ene 2027, 8:00 a. m. Abren Colombia, Ecuador y Panamá." */
function textoProximo(paises: VistaPais[], ahora: number): string {
  const cambios = paises.flatMap((v) => {
    const c = proximoCambio(v.programacion, v.pais, ahora);
    return c ? [{ ...c, pais: v.pais, local: v.programacion[c.campo]! }] : [];
  }).sort((a, b) => a.en - b.en);
  const primero = cambios[0];
  if (!primero) return "";
  const juntos = cambios.filter((c) => c.campo === primero.campo && c.local === primero.local);
  return `${fechaHora(primero.local)} ${VERBO[primero.campo][juntos.length > 1 ? 1 : 0]} ${listaPaises(juntos.map((c) => c.pais))}.`;
}

export default function PaisesFechas({ vista, conteos }: { vista: VistaPaises; conteos: Record<PaisSlug, { inscritos: number; medias: number }> }) {
  const router = useRouter();
  const [reloj, setReloj] = useState(vista.ahora);
  const [aviso, setAviso] = useState("");
  const [filtro, setFiltro] = useState<PaisSlug | "">("");
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  // Hora del servidor, que avanza sola: así un país cambia de estado en pantalla cuando llega su fecha.
  useEffect(() => {
    const diferencia = vista.ahora - Date.now();
    const t = setInterval(() => setReloj(Date.now() + diferencia), 10_000);
    return () => clearInterval(t);
  }, [vista.ahora]);
  const ahora = Math.max(reloj, vista.ahora);
  const de = (pais: PaisSlug) => vista.paises.find((v) => v.pais === pais)!;

  const editar = (v: VistaPais, cambios: Partial<Programacion> = {}) => {
    setAviso("");
    setEdicion({ pais: v.pais, version: v.version, actual: v.programacion, borrador: { ...v.programacion, modo: modoParaEditar(v.programacion, v.pais, ahora), ...cambios } });
  };
  const pedir = (pais: PaisSlug, version: number, antes: Programacion, nueva: Programacion) => {
    setAviso("");
    setError("");
    setPendiente({ pais, version, antes, nueva, escrito: "" });
  };
  /** Acción del menú de una fila. Si las fechas guardadas no la permiten, abre el editor para corregirlas. */
  const rapida = (v: VistaPais, cambios: Partial<Programacion>) => {
    const nueva = normalizar({ ...v.programacion, ...cambios }, v.programacion, v.pais, ahora);
    if (Object.keys(erroresDe(nueva, v.pais, ahora)).length) editar(v, cambios);
    else pedir(v.pais, v.version, v.programacion, nueva);
  };
  const accionesDe = (v: VistaPais): AccionMenu[] => {
    const fase = faseDe(v.programacion, v.pais, ahora);
    const cerrar: AccionMenu = { texto: "Cerrar país", icono: <Lock />, peligro: true, hacer: () => rapida(v, { modo: "cerrada" }) };
    if (fase === "abierta") return [{ texto: "Pausar", icono: <Pause />, hacer: () => rapida(v, { modo: "pausada" }) }, cerrar];
    if (fase === "pausada") return [{ texto: "Reanudar", icono: <Play />, hacer: () => rapida(v, { modo: "abierta" }) }, cerrar];
    if (fase === "prorroga") return [cerrar];
    if (fase === "cerrada") return [{ texto: "Abrir otra vez", icono: <Play />, hacer: () => rapida(v, { modo: "abierta", cierra: undefined, prorroga: undefined }) }];
    return [{ texto: "Abrir ahora", icono: <Play />, hacer: () => rapida(v, { modo: "abierta" }) }];
  };

  async function confirmar() {
    if (!pendiente || ocupado) return;
    const { pais, version, nueva } = pendiente;
    setOcupado(true);
    setError("");
    const r = await guardar(pais, version, nueva);
    setOcupado(false);
    const nombre = NOMBRE_PAIS[pais];
    if (r.ok) {
      setPendiente(null);
      setEdicion(null);
      setAviso(`Listo. ${nombre} quedó en ${FASES[faseDe(nueva, pais, ahora)].nombre}. El público lo verá en menos de un minuto.`);
      router.refresh();
    } else if (r.status === 409 && r.actual) {
      // Otra persona guardó antes: se conserva lo que esta quería hacer y se le muestra qué cambió.
      setEdicion({ pais, version: r.actual.version, actual: r.actual.programacion, borrador: nueva, conflicto: r.actual });
      setPendiente(null);
      router.refresh();
    } else if (r.errores) setError(Object.values(r.errores).join(" "));
    else if (r.status === 401) setError("Tu sesión terminó. Vuelve a entrar.");
    else if (r.status === 403) setError("Tu usuario no puede cambiar los países.");
    else setError(`No pudimos guardar el cambio. ${nombre} sigue en ${FASES[faseDe(pendiente.antes, pais, ahora)].nombre}. Revisa tu conexión e inténtalo otra vez.`);
  }

  const proximo = textoProximo(vista.paises, ahora);
  const historial = vista.historial.filter((h) => !filtro || h.pais === filtro);

  let dialogo = null;
  if (pendiente) {
    const { pais, antes, nueva, escrito } = pendiente;
    const nombre = NOMBRE_PAIS[pais];
    const [faseAntes, fase] = [faseDe(antes, pais, ahora), faseDe(nueva, pais, ahora)];
    const cambia = fase !== faseAntes;
    const cierra = cambia && fase === "cerrada" && (faseAntes === "abierta" || faseAntes === "pausada" || faseAntes === "prorroga");
    const titulo = !cambia ? `¿Guardar los cambios de ${nombre}?` : fase === "cerrada" ? `¿Cerrar ${nombre}?` : fase === "pausada" ? `¿Pausar ${nombre}?` : fase === "abierta" ? `¿Abrir ${nombre} ahora?` : `¿Guardar los cambios de ${nombre}?`;
    const boton = !cambia ? "Guardar cambios" : fase === "cerrada" ? `Cerrar ${nombre}` : fase === "pausada" ? `Pausar ${nombre}` : fase === "abierta" ? `Abrir ${nombre}` : "Guardar cambios";
    const icono = error ? <RotateCw /> : cambia && fase === "cerrada" ? <Lock /> : cambia && fase === "pausada" ? <Pause /> : cambia && fase === "abierta" ? <Play /> : <Save />;
    const { medias } = conteos[pais];
    dialogo = (
      <Confirmacion titulo={titulo} texto={cambia ? EFECTO[fase] : "El estado sigue igual. Solo cambia lo siguiente."} boton={error ? "Intentar de nuevo" : boton} icono={icono} peligro={cierra}
        ocupado={ocupado} error={error} bloqueado={cierra && escrito.trim().toLowerCase() !== nombre.toLowerCase()} alConfirmar={confirmar} alCerrar={() => setPendiente(null)}>
        <dl className="p-cambios">
          {filasDeCambio(antes, nueva, pais, ahora).map((f) => (
            <div key={f.nombre}><dt>{f.nombre}</dt><dd><span><span className="solo-lector">Antes: </span>{f.antes}</span><ArrowRight aria-hidden="true" /><b><span className="solo-lector">Después: </span>{f.despues}</b></dd></div>
          ))}
        </dl>
        {cierra && medias ? (
          <div className="p-conflicto">
            <TriangleAlert />
            <div>
              <p>{medias === 1 ? "1 persona tiene el formulario a medias y no podrá terminarlo." : `${medias.toLocaleString("es-CO")} personas tienen el formulario a medias y no podrán terminarlo.`}</p>
              <button type="button" className="btn btn-texto" disabled={ocupado} onClick={() => { setPendiente(null); editar(de(pais), { modo: "abierta" }); }}>Mejor programar el cierre con prórroga</button>
            </div>
          </div>
        ) : null}
        {cierra ? (
          <label className="campo"><span className="lbl">Para confirmar, escribe {nombre}</span>
            <input className="input input-sm" value={escrito} autoComplete="off" disabled={ocupado} onChange={(e) => setPendiente({ ...pendiente, escrito: e.target.value })} />
          </label>
        ) : null}
      </Confirmacion>
    );
  }

  return (
    <>
      <div className="t-cab"><div><h1>Países y fechas</h1><p>Abre, pausa, cierra o programa el formulario de cada país.</p></div></div>

      {aviso ? (
        <div className="aviso-panel ok" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{aviso}</span></div>
          <button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={() => setAviso("")}><X /></button></div>
      ) : null}
      {proximo ? <div className="p-proximo"><Clock /><span><b>Próximo cambio automático:</b> {proximo}</span></div> : null}

      <section className="caja tb-caja" aria-label="Países">
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de países">
          <table className="tbl tb p-tabla">
            <thead><tr>
              <th scope="col">País</th><th scope="col">Estado</th><th scope="col">Apertura</th><th scope="col">Cierre</th><th scope="col">Prórroga</th>
              <th scope="col" className="p-num">Inscritos</th><th scope="col" className="p-ultimo">Último cambio</th><th scope="col"><span className="solo-lector">Acciones</span></th>
            </tr></thead>
            <tbody>
              {vista.paises.map((v) => {
                const { nombre, clase } = FASES[faseDe(v.programacion, v.pais, ahora)];
                const { abre, cierra, prorroga } = v.programacion;
                const n = NOMBRE_PAIS[v.pais];
                return (
                  <tr key={v.pais}>
                    <td className="tb-pri"><span className="p-pais"><Bandera pais={v.pais} /><span><b>{n}</b><span className="sub-celda">{aLocal(ahora, v.pais) === aLocal(ahora, "col") ? "UTC−5" : "UTC−3"}</span></span></span></td>
                    <td><span className={`chip ${clase}`}>{nombre}</span></td>
                    <td><span className="tb-et">Abre: </span>{abre ? fechaHora(abre) : "Sin fecha"}</td>
                    <td><span className="tb-et">Cierra: </span>{cierra ? fechaHora(cierra) : "Sin fecha: la cierras tú"}</td>
                    <td><span className="tb-et">Prórroga: </span>{prorroga ? `Hasta ${fechaHora(prorroga)}` : "Sin prórroga"}</td>
                    <td className="p-num"><b>{conteos[v.pais].inscritos.toLocaleString("es-CO")}</b><span className="tb-et"> inscritos</span></td>
                    <td className="p-ultimo">{v.ultimoCambio}</td>
                    <td className="tb-fin"><span className="p-acciones">
                      <button type="button" className="btn-ico" aria-label={`Editar ${n}`} title="Editar" onClick={() => editar(v)}><Pencil /></button>
                      <MenuAcciones etiqueta={`Más acciones de ${n}`} acciones={accionesDe(v)} />
                    </span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="caja tb-caja" aria-labelledby="t-historial">
        <div className="tb-cab"><h2 id="t-historial" className="h-caja">Historial de cambios</h2>
          <select className="input input-sm p-filtro" aria-label="País del historial" value={filtro} onChange={(e) => setFiltro(e.target.value as PaisSlug | "")}>
            <option value="">Todos los países</option>
            {vista.paises.map((v) => <option key={v.pais} value={v.pais}>{NOMBRE_PAIS[v.pais]}</option>)}
          </select>
        </div>
        {historial.length === 0 ? <p className="tb-vacio">{filtro ? "Este país todavía no tiene cambios." : "Todavía no hay cambios."}</p> : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla del historial">
            <table className="tbl tb">
              <thead><tr><th scope="col">Fecha (hora de Colombia)</th><th scope="col">Quién</th><th scope="col">País</th><th scope="col">Qué cambió</th></tr></thead>
              <tbody>{historial.map((h) => <tr key={h.id}><td>{h.fecha}</td><td>{h.quien}</td><td>{NOMBRE_PAIS[h.pais]}</td><td className="p-que">{h.cambio}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>

      {edicion ? (
        <EditorPais key={edicion.pais} pais={edicion.pais} etapa={de(edicion.pais).etapa} actual={edicion.actual} borrador={edicion.borrador} conflicto={edicion.conflicto} ahora={ahora}
          alCambiar={(borrador) => setEdicion({ ...edicion, borrador })}
          alCargarNueva={() => setEdicion({ ...edicion, conflicto: undefined, borrador: { ...edicion.actual, modo: modoParaEditar(edicion.actual, edicion.pais, ahora) } })}
          alSeguir={() => setEdicion({ ...edicion, conflicto: undefined })}
          alRevisar={(nueva) => pedir(edicion.pais, edicion.version, edicion.actual, nueva)} alCerrar={() => setEdicion(null)} />
      ) : null}
      {dialogo}
    </>
  );
}
