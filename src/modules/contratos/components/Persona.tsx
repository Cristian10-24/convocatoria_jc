"use client";
// Una persona con cupo: su fila, el detalle con el seguimiento, el mensaje de WhatsApp y pasar o devolver su cupo.
import { ArrowRightLeft, Circle, CircleCheck, CircleX, ExternalLink, Eye, Info, LoaderCircle, MessageCircle, Phone, TriangleAlert, Undo2, UserRound, Users, UserX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones, { type AccionMenu } from "@/shared/ui/panel/MenuAcciones";
import { cifra, falta, MAX_MOTIVO, MIN_MOTIVO, vistaEstado, ZAPSIGN_WEB, type Estado } from "../config";
import type { VistaSiguiente } from "../service";
import { comentar, pedir, useCambio } from "./peticiones";
import { Copiar, Fallo, Pie } from "./Piezas";

const MAX_COMENTARIO = 1000;
export type VistaPersona = {
  id: string; nombre: string; detalle: string; lugar: string; ciudad: string; estado: Estado; linea: { texto: string; cuando: string; tipo: "ok" | "falta" | "mal" }[];
  comentarios: { id: string; por: string; cuando: string; texto: string }[]; firman: { nombre: string; que: string; datos: string[] }[]; /** El contacto de la inscripción es otro. */ contacto: string;
  plantilla: { nombre: string; url: string | null }; whatsapp: { visible: string; numero: string; mensaje: string; pais: string } | null;
  /** Para «Pasar el cupo» y «Devolver el cupo». */
  pasa: boolean; devuelve: string | null; abierto: boolean; zapsign: boolean; /** «Sin empezar» no se puede afirmar. */ sinDatos: boolean; /** Mover un cupo pide haberlo revisado en ZapSign. */ sinConexion: boolean; comenta: boolean; revision: number;
};
type Abre = "" | "ver" | "wha" | "pasar" | "devolver";
const chip = ({ estado, sinDatos }: VistaPersona) => { const e = vistaEstado(estado, sinDatos); return <span className={e.chip}>{e.nombre}</span>; };

/** Sin conexión el panel no sabe quién firmó: quien mueve el cupo lo revisa allá, lo confirma y dice por qué. */
function useRevision(pide: boolean) {
  const [revisado, setRevisado] = useState(false), [motivo, setMotivo] = useState("");
  const listo = !pide || (revisado && motivo.trim().length >= MIN_MOTIVO);
  const campos = (nombre: string) => pide ? <section aria-label="Revisión en ZapSign" className="kt-revision">
    <div className="d-alerta" role="note"><TriangleAlert /><div className="kt-crece"><b>El panel no sabe si {nombre} ya firmó</b><div>No está conectado a ZapSign. Búscalo allá antes de seguir. <a href={ZAPSIGN_WEB} target="_blank" rel="noopener">Abrir ZapSign</a></div></div></div>
    <label className="kt-check"><input type="checkbox" checked={revisado} onChange={(e) => setRevisado(e.target.checked)} /><span>Revisé en ZapSign y {nombre} no ha firmado</span></label>
    <label className="campo"><span className="lbl">Motivo</span><textarea className="input kt-area" rows={2} maxLength={MAX_MOTIVO} placeholder="Por qué se mueve este cupo" value={motivo} onChange={(e) => setMotivo(e.target.value)} /><span className="kt-suave">Lo ve todo el equipo.</span></label></section> : null;
  return { listo, campos, datos: pide ? { sinZapsign: { revisado: true as const, motivo: motivo.trim() } } : {} };
}

export function FilaPersona({ v, children }: { v: VistaPersona; children: ReactNode }) {
  const router = useRouter(), [abre, setAbre] = useState<Abre>(""), cerrar = () => setAbre(""), destaca = v.pasa && !falta(v.estado);
  const menu: AccionMenu[] = [{ texto: "Ver detalle y seguimiento", icono: <Eye />, hacer: () => setAbre("ver") }, ...(v.pasa ? [{ texto: "Pasar el cupo", icono: <ArrowRightLeft />, hacer: () => setAbre("pasar") }] : []), ...(v.devuelve ? [{ texto: "Devolver el cupo", icono: <Undo2 />, hacer: () => setAbre("devolver") }] : []), { texto: "Ver la ficha", icono: <UserRound />, hacer: () => router.push(`/admin/inscritos/${v.id}`) }];
  return (
    <>
      <td className="tb-pri"><button type="button" className="kt-enlace" onClick={() => setAbre("ver")}>{v.nombre}</button><span className="sub-celda">{v.detalle}</span></td>{children}
      <td className="tb-fin"><span className="kt-acc">
        {destaca ? <button type="button" className="btn btn-borde kt-solo-ancho" onClick={() => setAbre("pasar")}>Pasar el cupo</button> : null}
        {v.whatsapp ? <button type="button" className="btn btn-borde" aria-label={`Escribir por WhatsApp a ${v.nombre}`} onClick={() => setAbre("wha")}><MessageCircle /><span className="kt-solo-ancho">WhatsApp</span></button> : null}
        <MenuAcciones etiqueta={`Más acciones de ${v.nombre}`} acciones={menu} /></span>
        {abre === "ver" ? <Detalle v={v} cerrar={cerrar} ir={setAbre} /> : abre === "wha" && v.whatsapp ? <Whatsapp v={v} w={v.whatsapp} cerrar={cerrar} listo={() => setAbre("ver")} /> : abre === "pasar" ? <Pasar v={v} cerrar={cerrar} /> : abre === "devolver" ? <Devolver v={v} cerrar={cerrar} /> : null}
      </td>
    </>
  );
}

function Detalle({ v, cerrar, ir }: { v: VistaPersona; cerrar: () => void; ir: (a: Abre) => void }) {
  const router = useRouter(), [texto, setTexto] = useState(""), [ocupado, setOcupado] = useState(false), [error, setError] = useState("");
  async function guardar() {
    setOcupado(true); setError("");
    const r = await comentar(v.id, texto.trim());
    setOcupado(false);
    if (!r.ok) return setError(r.mensaje);
    setTexto("");
    router.refresh();
  }
  const Marca = { ok: CircleCheck, falta: Circle, mal: CircleX };
  return (
    <Cajon abierto alCerrar={cerrar} etiquetaCerrar="Cerrar" titulo={<><h2>{v.nombre}</h2><p className="kt-suave">{v.detalle}</p></>}
      pie={<><Link className="btn btn-borde" href={`/admin/inscritos/${v.id}`}><UserRound />Ver la ficha</Link>{v.pasa ? <button type="button" className="btn btn-borde" onClick={() => ir("pasar")}><ArrowRightLeft />Pasar el cupo</button> : null}{v.zapsign && !falta(v.estado) ? <a className="btn btn-primario" href={ZAPSIGN_WEB} target="_blank" rel="noopener"><ExternalLink />Abrir ZapSign</a> : null}{v.whatsapp ? <button type="button" className="btn btn-primario" onClick={() => ir("wha")}><MessageCircle />WhatsApp</button> : null}</>}>
      <div>{chip(v)}</div>
      <section aria-label="Contrato"><h3 className="kt-h3">Contrato</h3><ul className="kt-recorrido">{v.linea.map((x, i) => { const I = Marca[x.tipo]; return <li key={i} className={x.tipo === "ok" ? "kt-ok" : x.tipo === "mal" ? "kt-mal" : undefined}><I /><div><b>{x.texto}</b><span className="kt-suave">{x.cuando}</span></div></li>; })}</ul></section>
      <section aria-label="Seguimiento"><h3 className="kt-h3">Seguimiento</h3>
        {v.comenta ? <form className="kt-anotar" onSubmit={(e) => { e.preventDefault(); void guardar(); }}><textarea className="input kt-area" rows={2} maxLength={MAX_COMENTARIO} aria-label="Qué hablaste con la persona" placeholder="Qué hablaste con la persona" value={texto} disabled={ocupado} onChange={(e) => setTexto(e.target.value)} />
          <div><span className="kt-suave">Lo ve todo el equipo. También queda en su ficha.</span><button type="submit" className="btn btn-borde" disabled={ocupado || !texto.trim()}>{ocupado ? <LoaderCircle className="giro" /> : null}Guardar</button></div><Fallo texto={error} /></form> : null}
        {v.comentarios.length ? <ul className="kt-previas">{v.comentarios.map((c) => <li key={c.id}><div><b>{c.por}</b> <span className="kt-cuando">{c.cuando}</span><p>{c.texto}</p></div></li>)}</ul> : <p className="kt-suave">Nadie ha anotado nada todavía.</p>}</section>
      <section aria-label="Quién firma"><h3 className="kt-h3">Quién firma</h3>{v.firman.map((q, i) => <div key={i} className="kt-firma"><b>{q.nombre}</b><span className="kt-suave">{q.que}</span>{q.datos.map((d) => <span key={d}>{d}</span>)}</div>)}{v.contacto ? <div className="aviso-info"><Info /><span>{v.contacto}</span></div> : null}</section>
      <section aria-label="Plantilla"><h3 className="kt-h3">Plantilla</h3><div className="kt-entre"><span>{v.plantilla.nombre}</span>{v.plantilla.url ? <Copiar url={v.plantilla.url} nombre={v.plantilla.nombre} /> : <span className="kt-ambar">Falta el enlace</span>}</div></section>
    </Cajon>
  );
}

function Whatsapp({ v, w, cerrar, listo }: { v: VistaPersona; w: NonNullable<VistaPersona["whatsapp"]>; cerrar: () => void; listo: () => void }) {
  const router = useRouter(), [texto, setTexto] = useState(w.mensaje), vacio = !texto.trim();
  // El enlace se abre solo; aquí queda anotado. No se puede saber si el mensaje se envió.
  const abrir = () => { void pedir({ accion: "whatsapp", lugar: v.lugar, id: v.id }).then(() => router.refresh()); listo(); };
  return (
    <Cajon abierto alCerrar={cerrar} etiquetaCerrar="Cerrar" titulo={<><h2>Escribir por WhatsApp</h2><p className="kt-suave">{v.nombre}</p></>}
      pie={<><button type="button" className="btn btn-borde" onClick={cerrar}>Cancelar</button>{vacio ? <button type="button" className="btn btn-primario" disabled><MessageCircle />Abrir WhatsApp</button> : <a className="btn btn-primario" href={`https://wa.me/${w.numero}?text=${encodeURIComponent(texto.trim())}`} target="_blank" rel="noopener noreferrer" onClick={abrir}><MessageCircle />Abrir WhatsApp</a>}</>}>
      <div>{chip(v)}</div>
      <div><b className="kt-numero">{w.visible}</b><span className="kt-suave">Número del participante. {w.pais}</span></div>
      <label className="campo"><span className="lbl">Mensaje</span><textarea className="input kt-area" rows={9} maxLength={1500} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
      <p className="kt-p">WhatsApp se abre con este mensaje y tú lo envías desde ahí. Queda anotado en el seguimiento.</p>
    </Cajon>
  );
}

function Pasar({ v, cerrar }: { v: VistaPersona; cerrar: () => void }) {
  const rev = useRevision(v.sinConexion), [x, setX] = useState<{ revision: number; siguiente: VistaSiguiente | null } | null>(null), [vez, setVez] = useState(0), [mal, setMal] = useState(""), { ocupado, error, setError, guardar } = useCambio(), s = x?.siguiente;
  useEffect(() => {
    let vivo = true;
    void pedir<{ revision: number; siguiente: VistaSiguiente | null }>({ accion: "siguiente", lugar: v.lugar, id: v.id }).then((r) => { if (vivo) { if (r.ok) setX(r.datos); else setMal(r.mensaje); } });
    return () => { vivo = false; };
  }, [v.lugar, v.id, vez]);
  const otra = () => { if (x && s) void guardar({ accion: "noAcepta", lugar: v.lugar, revision: x.revision, id: s.id }, () => { setX(null); setVez((n) => n + 1); }); };
  const pasar = () => { if (x && s) void guardar({ accion: "pasar", lugar: v.lugar, revision: x.revision, id: v.id, a: s.id, ...rev.datos }, cerrar); };
  return (
    <Cajon abierto alCerrar={cerrar} etiquetaCerrar="Cerrar" titulo={<><h2>Pasar el cupo</h2><p className="kt-suave">{v.ciudad}</p></>} pie={s ? <Pie cancelar={cerrar} guardar={pasar} ocupado={ocupado} bloqueado={!rev.listo} texto="Pasar el cupo" icono={<ArrowRightLeft />} /> : <button type="button" className="btn btn-borde" onClick={cerrar}>Cerrar</button>}>
      <section aria-label="Quién deja el cupo"><h3 className="kt-h3">Deja el cupo</h3><div className="kt-fila-t"><b>{v.nombre}</b>{chip(v)}</div></section>
      {v.abierto ? <div className="d-alerta" role="note"><TriangleAlert /><span>Su contrato sigue abierto en ZapSign. Cancélalo allá para que no lo firme después.</span></div> : null}
      <Fallo texto={error || mal} />
      {error ? <button type="button" className="btn btn-borde" onClick={() => { setError(""); setX(null); setVez((n) => n + 1); }}>Volver a revisar</button> : null}
      {!x && !mal ? <p className="kt-p" role="status"><LoaderCircle className="giro" /> Buscando quién sigue…</p> : null}
      {s ? <>
        <section aria-label="Quién recibe el cupo"><h3 className="kt-h3">Lo recibe</h3><div className="kt-recibe">
          <div className="kt-entre kt-quien"><div><b>{s.nombre}</b><span className="kt-suave">{s.detalle}</span></div>{s.puntos === null ? null : <div className="kt-puntos"><b>{cifra(s.puntos)}</b><span className="kt-suave">puntos</span></div>}</div>
          <p className={s.imposible ? "kt-p kt-ambar" : "kt-p"}>{s.razon}</p>
          <ul className="kt-tels">{s.telefonos.map((t) => <li key={t.que}><div><b>{t.nombre}</b><span className="kt-suave">{t.que}</span><span>{t.numero}</span></div><a className="btn btn-borde" href={`tel:${t.numero.replace(/[^\d+]/g, "")}`} aria-label={`Llamar a ${t.nombre}`} title="Llamar"><Phone /></a></li>)}</ul></div></section>
        <button type="button" className="btn btn-borde" disabled={ocupado} onClick={otra}><UserX />No lo acepta, ver la siguiente</button>
        {rev.campos(v.nombre)}
        <p className="kt-p">Confirma con esa persona antes de pasarle el cupo. Después, envíale desde Correos el enlace de su plantilla: {s.plantilla}.{s.sinPlantilla ? " Todavía falta ese enlace en «Plantillas»." : ""}</p>
      </> : x ? <div className="aviso-err" role="note"><Users /><div><b>La lista de espera de {v.ciudad} se agotó</b><div>No queda nadie a quien pasar este cupo. Puedes devolver a la lista a quien antes no lo aceptó.</div></div></div> : null}
    </Cajon>
  );
}
function Devolver({ v, cerrar }: { v: VistaPersona; cerrar: () => void }) {
  const { ocupado, error, guardar } = useCambio(), rev = useRevision(v.sinConexion);
  return <Confirmacion titulo={`¿Devolver el cupo a ${v.nombre}?`} texto={`${v.devuelve} vuelve a la lista de espera. Hazlo solo si todavía no ha empezado su contrato.`} boton="Devolver el cupo" icono={<Undo2 />} ocupado={ocupado} error={error} bloqueado={!rev.listo} alCerrar={cerrar} alConfirmar={() => void guardar({ accion: "devolver", lugar: v.lugar, revision: v.revision, id: v.id, ...rev.datos }, cerrar)}>{rev.campos(v.devuelve ?? "la otra persona")}</Confirmacion>;
}

/** Alguien de la lista de espera. */
export function AccionesEspera({ id, nombre, lugar, revision, no }: { id: string; nombre: string; lugar: string; revision: number; no: boolean }) {
  const router = useRouter(), { error, setError, guardar } = useCambio();
  return <><MenuAcciones etiqueta={`Más acciones de ${nombre}`} acciones={[no ? { texto: "Devolver a la lista", icono: <Undo2 />, hacer: () => void guardar({ accion: "vuelve", lugar, revision, id }, () => {}) } : { texto: "No acepta el cupo", icono: <UserX />, hacer: () => void guardar({ accion: "noAcepta", lugar, revision, id }, () => {}) }, { texto: "Ver la ficha", icono: <UserRound />, hacer: () => router.push(`/admin/inscritos/${id}`) }]} />
    {error ? <Confirmacion titulo="No se pudo completar" texto={error} alCerrar={() => { setError(""); router.refresh(); }} /> : null}</>;
}
