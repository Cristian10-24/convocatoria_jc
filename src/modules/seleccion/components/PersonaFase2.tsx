"use client";
// Una persona de la fase 2: sus dos tareas, lo que respondió, si cumple y, en Resultado, su decisión. Los datos se piden al
// abrir. Al revisar una por una, guardar lleva a la siguiente persona sin revisar.
import { ArrowRight, BookOpenText, Check, CircleDashed, Eye, Hand, LoaderCircle, Mail, Pencil, Save, TriangleAlert, Undo2, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import { cuantas, formatoNumero, MIN_MOTIVO } from "../fase1/config";
import { MAX_MOTIVO } from "../fase2/archivos";
import { ESTADO_AVANCE, ESTADO_VALOR } from "../fase2/filtros";
import type { DetalleFase2 } from "../fase2/service";
import { enviarJson, textoError } from "./peticiones";

const API = "/api/admin/seleccion/fase-2";
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));

type Props = { id: string; nombre: string; puede: boolean; /** En Resultado también se cambia la decisión. */ decide?: boolean; /** Botón con texto, para revisar una por una. */ boton?: { texto: string; principal: boolean } };

export default function PersonaFase2({ id: inicial, nombre, puede, decide, boton }: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [d, setD] = useState<DetalleFase2 | null>(null);
  const [cumple, setCumple] = useState<boolean | null>(null);
  const [motivo, setMotivo] = useState("");
  const [cambia, setCambia] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [quedan, setQuedan] = useState<string>("");
  const [guardo, setGuardo] = useState(false);
  const pedida = useRef("");

  async function cargar(id: string) {
    pedida.current = id;
    setD(null); setCumple(null); setMotivo(""); setCambia(null); setError("");
    try {
      const res = await fetch(`${API}/persona/${id}`, { credentials: "same-origin" });
      const datos = res.ok ? ((await res.json()) as DetalleFase2) : null;
      // Si mientras tanto se abrió otra persona, esta respuesta ya no sirve.
      if (pedida.current !== id) return;
      if (!datos) return setError(res.status === 404 ? "Esta persona ya no está en la fase 2. Recarga la página." : textoError(res.status));
      setD(datos);
      setCumple(datos.valoracion?.cumple ?? null);
      setMotivo(datos.valoracion?.motivo ?? "");
    } catch { if (pedida.current === id) setError(textoError(0)); }
  }
  function cerrar() {
    setAbierto(false);
    if (guardo) { setGuardo(false); router.refresh(); }
  }
  async function valorar(seguir: boolean) {
    if (!d || cumple === null) return;
    setOcupado(true);
    setError("");
    try {
      const res = await fetch(`${API}/valoracion`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: d.id, cumple, motivo: cumple ? "" : motivo }), credentials: "same-origin" });
      const r = (await res.json().catch(() => ({}))) as { mensaje?: string; siguiente?: { id: string; quedan: number } | null };
      if (!res.ok) setError(r.mensaje ?? textoError(res.status));
      else if (seguir && r.siguiente) {
        setGuardo(true);
        setQuedan(`Guardado. Faltan ${cuantas(r.siguiente.quedan)} por revisar.`);
        await cargar(r.siguiente.id);
      } else { setGuardo(false); setAbierto(false); router.refresh(); }
    } catch { setError(textoError(0)); }
    setOcupado(false);
  }
  async function decidir(pasa: boolean | null) {
    if (!d) return;
    if (pasa !== null && (cambia ?? "").trim().length < MIN_MOTIVO) return setError(`Escribe el motivo, con al menos ${MIN_MOTIVO} letras.`);
    setOcupado(true);
    setError("");
    const mensaje = await enviarJson(`${API}/decision`, "POST", { id: d.id, pasa, motivo: cambia ?? "" });
    setOcupado(false);
    if (mensaje) setError(mensaje);
    else { setAbierto(false); router.refresh(); }
  }

  const giro = <LoaderCircle className="giro" />, r = decide ? d?.resultado : null;
  const valora = Boolean(puede && d?.respuestas && cambia === null);
  const distinta = d && (cumple !== (d.valoracion?.cumple ?? null) || (cumple === false && motivo.trim() !== (d.valoracion?.motivo ?? "")));
  const pie = !d || !puede ? undefined : cambia !== null && r ? (
    <><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => { setCambia(null); setError(""); }}>Cancelar</button>
      <button type="button" className={r.pasa ? "btn btn-peligro" : "btn btn-primario"} disabled={ocupado} onClick={() => void decidir(!r.pasa)}>{ocupado ? giro : <Hand />}Cambiar a «{r.pasa ? "No pasa" : "Pasa"}»</button></>
  ) : r && !distinta ? (
    r.mano ? <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void decidir(null)}>{ocupado ? giro : <Undo2 />}Volver a la decisión del sistema</button>
      : <button type="button" className="btn btn-borde" onClick={() => setCambia("")}><Pencil />Cambiar a «{r.pasa ? "No pasa" : "Pasa"}»</button>
  ) : valora ? (
    decide ? <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void valorar(false)}>{ocupado ? giro : <Save />}Guardar valoración</button>
      : <><button type="button" className="btn btn-borde" disabled={ocupado || !distinta} onClick={() => void valorar(false)}><Save />Guardar</button>
        <button type="button" className="btn btn-primario" disabled={ocupado || cumple === null} onClick={() => void valorar(true)}>{ocupado ? giro : <ArrowRight />}Guardar y ver la siguiente</button></>
  ) : undefined;

  const abrir = () => { setQuedan(""); setAbierto(true); void cargar(inicial); };
  return (
    <>
      {boton ? <button type="button" className={boton.principal ? "btn btn-primario" : "btn btn-borde"} onClick={abrir}><BookOpenText />{boton.texto}</button>
        : <button type="button" className="btn-ico" aria-haspopup="dialog" aria-label={`Abrir a ${nombre}`} title="Abrir" onClick={abrir}><Eye /></button>}
      <Cajon abierto={abierto} alCerrar={cerrar} titulo={<h2>{d?.nombre ?? (nombre || "Revisar respuestas")}</h2>} etiquetaCerrar="Cerrar" clase="cajon-lista" pie={pie}>
        {quedan ? <p className="se-suave se-p" role="status">{quedan}</p> : null}
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        {!d ? (error ? null : <p className="se-suave" role="status">Cargando…</p>) : (
          <>
            <div><Link className="btn btn-borde" href={`/admin/inscritos/${d.id}?de=f2`}><UserRound />Abrir la ficha completa</Link></div>
            <div className="se-persona"><span className="sub-celda">{d.radicado}</span><span>{d.ciudad}, {NOMBRE_PAIS[d.pais]}{d.menor ? ". Menor de edad" : ""}</span></div>
            <div className="f2-puntos">
              <div>{r ? <span className={r.pasa ? "chip c-si" : "chip c-mal"}>{r.pasa ? "Pasa" : "No pasa"}</span> : <span className={ESTADO_AVANCE[d.estado].clase}>{ESTADO_AVANCE[d.estado].nombre}</span>}
                <span className="f2-marca se-suave"><Mail />{d.correo ? <>Correo con el acceso: {d.correo.nombre.toLowerCase()}</> : "Todavía no tiene acceso"}</span></div>
              <div>{d.puntos === null ? <span className="se-suave">Sin puntaje de la prueba</span> : <><b>{formatoNumero.format(d.puntos)}</b><span className="se-suave">de 100 en la prueba</span></>}</div>
            </div>
            {r ? (r.mano ? <div className="aviso-info"><Hand /><span><b>Decisión cambiada a mano.</b> {r.mano.motivo}<span className="sub-celda">Por {r.mano.por}, el {cuando(r.mano.en)}</span><span className="sub-celda">El sistema había dicho «{r.sistema ? "Pasa" : "No pasa"}». {r.motivo}</span></span></div>
              : <p className="se-p">{r.motivo}</p>) : null}
            {cambia !== null ? (
              <label className="campo"><span className="lbl">Motivo del cambio</span>
                <textarea className="input f1-texto" rows={3} maxLength={500} value={cambia} autoFocus onChange={(e) => { setCambia(e.target.value); setError(""); }} />
                <span className="ayuda">Queda en el historial con tu nombre y la fecha.</span></label>
            ) : null}
            {!d.respuestas ? <div className="aviso-info"><CircleDashed /><span>Todavía no envía sus respuestas.</span></div>
              : d.respuestas.map((x, i) => <section key={i} className="f2-respuesta"><h3 className="se-h3">{x.pregunta}</h3><p>{x.texto}</p></section>)}
            {valora ? (
              <section aria-label="Valoración"><h3 className="se-h3">¿Lo que respondió es acorde a las preguntas?</h3>
                <div className="f2-valor" role="group" aria-label="Valoración">
                  <button type="button" className="si" aria-pressed={cumple === true} onClick={() => { setCumple(true); setError(""); }}><Check />Cumple</button>
                  <button type="button" className="no" aria-pressed={cumple === false} onClick={() => { setCumple(false); setError(""); }}><X />No cumple</button>
                </div>
                {cumple === false ? <label className="campo f2-motivo"><span className="lbl">Motivo <span className="opcional">(opcional)</span></span><input className="input input-sm" maxLength={MAX_MOTIVO} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label> : null}
              </section>
            ) : d.respuestas ? (
              <div className="f1-decision"><h3 className="se-h3 se-p">Valoración</h3><span className={ESTADO_VALOR[!d.valoracion ? "por" : d.valoracion.cumple ? "si" : "no"].clase}>{ESTADO_VALOR[!d.valoracion ? "por" : d.valoracion.cumple ? "si" : "no"].nombre}</span><span>{d.valoracion?.motivo}</span></div>
            ) : null}
            {d.valoracion ? <p className="ayuda">{d.valoracion.via === "mano" ? "Revisada a mano" : "Revisada con archivo"} por {d.valoracion.por}, el {cuando(d.valoracion.en)}</p> : null}
            {d.respondio ? <p className="ayuda">Envió sus respuestas el {cuando(d.respondio)}</p> : null}
          </>
        )}
      </Cajon>
    </>
  );
}
