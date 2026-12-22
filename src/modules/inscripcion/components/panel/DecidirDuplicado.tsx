"use client";
// Encabezado del grupo, con los botones para decidir y la decisión vigente. Decidir no borra ni envía nada y se puede
// cambiar, así que solo «Es la misma persona» abre un panel: hay que elegir cuál se conserva. El servidor revisa todo otra
// vez y rechaza la decisión si el grupo cambió mientras tanto.
import { ArrowRight, CircleCheck, Info, LoaderCircle, Save, TriangleAlert, Undo2, UserCheck, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import { ESTADO_GRUPO } from "../../config/duplicados";
import type { DecisionVista, GrupoVista, RegistroVisible } from "../../panel/revision";
import { fechaHoraDe } from "./fechasDuplicados";

type Cuerpo = { tipo: "misma"; ids: string[]; conserva: string; nota?: string } | { tipo: "distintas" | "reabierta" };
type Borrador = { ids: string[]; conserva: string; nota: string; error: string };

function textoDecision(d: DecisionVista): string {
  if (d.tipo === "distintas") return "Todas las inscripciones siguen en el proceso.";
  if (!d.conserva.length) return "Se conserva la inscripción de otro país.";
  return d.conserva.length === 1 ? `Se conserva la inscripción ${d.conserva[0]}.` : `Se conservan las inscripciones ${d.conserva.join(" y ")}.`;
}
const TITULO = { misma: "Es la misma persona", distintas: "Son personas distintas" } as const;

type Props = { grupo: GrupoVista; volver: ReactNode; puedeDecidir: boolean; siguiente?: string };

export default function DecidirDuplicado({ grupo, volver, puedeDecidir, siguiente }: Props) {
  const router = useRouter();
  const [refrescando, refrescar] = useTransition();
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const cajaAviso = useRef<HTMLDivElement>(null);
  const ocupado = guardando || refrescando;
  const { decision, anterior, registros } = grupo;
  const estado = ESTADO_GRUPO[decision?.tipo ?? "pendiente"];

  // Los botones cambian al decidir: el foco pasa al aviso en lugar de perderse.
  useEffect(() => { if (aviso) cajaAviso.current?.focus(); }, [aviso]);

  const visibles = registros.filter((r): r is RegistroVisible => !r.reservada);
  const decide = puedeDecidir && visibles.length === registros.length;
  // En un grupo ya revisado solo se puede sumar otra persona con las que no tienen marca.
  const elegibles = decision ? visibles.filter((r) => !r.marca) : visibles;
  const varias = elegibles.length > 2;

  function abrir() {
    const previa = !decision && grupo.personas.length === 1 ? grupo.personas[0]! : null;
    setAviso(null);
    setBorrador({ ids: elegibles.length === 2 ? elegibles.map((r) => r.id) : (previa?.ids.filter((x) => elegibles.some((r) => r.id === x)) ?? []), conserva: previa?.conserva ?? "", nota: "", error: "" });
  }

  async function decidir(cuerpo: Cuerpo, listo: string) {
    if (ocupado) return;
    setGuardando(true);
    let status = 0;
    try {
      const res = await fetch(`/api/admin/duplicados/${grupo.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...cuerpo, huella: grupo.huella }), credentials: "same-origin" });
      status = res.status;
    } catch { /* sin conexión: status 0 */ }
    setGuardando(false);
    if (status === 200 || status === 409 || status === 404) {
      setBorrador(null);
      setAviso(status === 200 ? { texto: listo } : { mal: true, texto: "Este grupo cambió mientras lo revisabas y tu decisión no se guardó. Ya ves la versión nueva: revísala antes de decidir." });
      refrescar(() => router.refresh());
      return;
    }
    const error = status === 401 ? "Tu sesión terminó. Vuelve a entrar." : status === 403 ? "Tu usuario no puede decidir sobre los duplicados." : "No pudimos guardar la decisión. Revisa tu conexión e inténtalo otra vez.";
    if (cuerpo.tipo === "misma") setBorrador((b) => b && { ...b, error });
    else setAviso({ mal: true, texto: error });
  }

  function guardarMisma() {
    if (!borrador) return;
    const { ids, conserva, nota } = borrador;
    if (ids.length < 2) return setBorrador({ ...borrador, error: "Marca al menos dos inscripciones." });
    if (!ids.includes(conserva)) return setBorrador({ ...borrador, error: "Elige cuál inscripción se conserva." });
    const radicado = visibles.find((r) => r.id === conserva)?.radicado ?? "";
    void decidir({ tipo: "misma", ids, conserva, ...(nota.trim() ? { nota: nota.trim() } : {}) }, `Listo. Se conserva la inscripción ${radicado}.`);
  }

  const marcar = (id: string) => setBorrador((b) => {
    if (!b) return b;
    const ids = b.ids.includes(id) ? b.ids.filter((x) => x !== id) : [...b.ids, id];
    return { ...b, ids, conserva: ids.includes(b.conserva) ? b.conserva : "", error: "" };
  });
  const elegidas = borrador ? elegibles.filter((r) => borrador.ids.includes(r.id)) : [];
  const giro = <LoaderCircle className="giro" />;

  return (
    <>
      <div>
        {volver}
        <div className="t-cab">
          <div className="du-cab"><h1>Comparar {registros.length} inscripciones</h1><span className={estado.clase}>{estado.nombre}</span></div>
          <div className="du-acciones">
            {decide && !decision ? <>
              <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void decidir({ tipo: "distintas" }, "Listo. Quedaron como personas distintas y siguen en el proceso.")}>{ocupado && !borrador ? giro : <Users />}Son personas distintas</button>
              <button type="button" className="btn btn-primario" disabled={ocupado} onClick={abrir}><UserCheck />Es la misma persona</button>
            </> : null}
            {decide && decision ? <>
              <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => void decidir({ tipo: "reabierta" }, "El grupo volvió a «Por revisar». Todas las inscripciones siguen en el proceso.")}>{ocupado && !borrador ? giro : <Undo2 />}Volver a revisar</button>
              {decision.tipo === "misma" && elegibles.length > 1 ? <button type="button" className="btn btn-borde" disabled={ocupado} onClick={abrir}><UserCheck />Marcar otra persona</button> : null}
              {siguiente ? <Link className="btn btn-primario" href={siguiente}><ArrowRight />Revisar el siguiente</Link> : null}
            </> : null}
          </div>
        </div>
      </div>

      {aviso ? (
        <div ref={cajaAviso} tabIndex={-1} className={`aviso-panel du-aviso ${aviso.mal ? "mal" : "ok"}`} role={aviso.mal ? "alert" : "status"}>
          {aviso.mal ? <TriangleAlert /> : <CircleCheck />}
          <div className="aviso-panel-texto"><span>{aviso.texto}</span></div>
          <button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={() => setAviso(null)}><X /></button>
        </div>
      ) : null}
      {decision ? (
        <div className="du-decision">
          <CircleCheck />
          <div><b>{TITULO[decision.tipo]}</b><p>{textoDecision(decision)}</p>{decision.nota ? <p className="du-nota">{decision.nota}</p> : null}<p className="sub-celda">{decision.por}, {fechaHoraDe(decision.en)}</p></div>
        </div>
      ) : null}
      {anterior ? (
        <div className="d-alerta" role="note">
          <TriangleAlert />
          <div><b>El grupo cambió después de la última decisión</b><p className="du-previa">Había quedado así: {TITULO[anterior.tipo].toLowerCase()}. {textoDecision(anterior)} Sigue valiendo hasta que se decida otra vez. {anterior.por}, {fechaHoraDe(anterior.en)}.</p></div>
        </div>
      ) : null}

      <Cajon abierto={Boolean(borrador)} alCerrar={() => setBorrador(null)} titulo={<h2>Es la misma persona</h2>} etiquetaCerrar="Cerrar sin guardar" clase="cajon-duplicado"
        pie={<>
          <button type="button" className="btn btn-borde" disabled={guardando} onClick={() => setBorrador(null)}>Cancelar</button>
          <button type="button" className="btn btn-primario" disabled={guardando} onClick={guardarMisma}>{guardando ? giro : <Save />}{guardando ? "Guardando…" : "Guardar decisión"}</button>
        </>}>
        {borrador ? <>
          {borrador.error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{borrador.error}</span></div> : null}
          {varias ? (
            <fieldset className="du-campo">
              <legend>¿Cuáles son de la misma persona?</legend>
              <p className="ayuda">Las que no marques quedan como personas distintas.</p>
              {elegibles.map((r) => (
                <label key={r.id} className="du-marcar"><input type="checkbox" checked={borrador.ids.includes(r.id)} onChange={() => marcar(r.id)} />
                  <span><b>{r.nombre}</b><span className="sub-celda">{r.radicado}. {r.tipoDocumento} {r.documento}</span></span></label>
              ))}
            </fieldset>
          ) : null}
          {elegidas.length > 1 ? (
            <fieldset className="du-campo">
              <legend>¿Cuál inscripción se conserva?</legend>
              <div className="du-opciones">
                {elegidas.map((r) => (
                  <label key={r.id} className={borrador.conserva === r.id ? "du-opcion elegida" : "du-opcion"}>
                    <input type="radio" name="conserva" checked={borrador.conserva === r.id} onChange={() => setBorrador({ ...borrador, conserva: r.id, error: "" })} />
                    <span><b>{r.radicado}</b><span className="sub-celda">{r.tipoDocumento}, {fechaHoraDe(r.creadoEn, r.pais)}</span></span>
                    {r === elegidas.at(-1) ? <span className="du-reciente">La más reciente</span> : null}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="aviso-info"><Info /><span>Lo que no se conserva queda como «Repetida» y no entra a la selección. No se borra, no se envía ningún correo y puedes cambiar la decisión.</span></div>
          <label className="campo"><span className="lbl">Nota <span className="opcional">(opcional)</span></span>
            <textarea className="input du-texto" rows={2} maxLength={500} value={borrador.nota} onChange={(e) => setBorrador({ ...borrador, nota: e.target.value })} /></label>
        </> : null}
      </Cajon>
    </>
  );
}
