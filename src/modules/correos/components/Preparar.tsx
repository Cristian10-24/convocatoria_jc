"use client";
// «Preparar envío» (diseño aprobado, dic. 2026), en cuatro pasos: destinatarios, mensaje, prueba y confirmar. Lo que se
// muestra aquí lo vuelve a calcular el servidor antes de enviar.
import { ArrowLeft, Check, ChevronRight, CircleAlert, CircleCheck, LoaderCircle, Lock, Mail, RefreshCw, Send, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { armarCorreo, EJEMPLO } from "@/shared/correos/armar";
import { detalleGrupo, errorTexto, faseCorta, fraseRara, partes, type Clave, type Grupo } from "@/shared/correos/plantillas";
import Cajon from "@/shared/ui/panel/Cajon";
import { n, personas } from "../reglas";
import type { Preparacion } from "../service";
import EditorTexto from "./EditorTexto";
import { rutaPreparar, rutaSeguir } from "./Envios";
import { pedir } from "./peticion";
import VistaPrevia from "./VistaPrevia";
import "./correos.css";

const PASOS = ["Destinatarios", "Mensaje", "Prueba", "Confirmar"];
type Props = { d: Preparacion; opciones: { id: string; nombre: string; claves: { clave: Clave; grupo: Grupo }[] }[]; miCorreo: string | null; tanda: number };
export default function Preparar({ d, opciones, miCorreo, tanda }: Props) {
  const router = useRouter(), { clave, grupo } = d.plantilla;
  const [paso, setPaso] = useState(1), [texto, setTexto] = useState(d.plantilla.texto), [guardada, setGuardada] = useState({ texto: d.plantilla.texto, version: d.plantilla.version });
  const [prueba, setPrueba] = useState(d.prueba), [ocupado, setOcupado] = useState(false), [error, setError] = useState(""), [numero, setNumero] = useState(""), [ver, setVer] = useState<number | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null), primera = useRef(true);
  useEffect(() => { if (primera.current) primera.current = false; else titulo.current?.focus(); }, [paso]);
  const van = d.cifras.pendientes, fuera = d.fuera.reduce((t, f) => t + f.total, 0), enCurso = d.estado === "enviando" || d.estado === "pausado", fase = faseCorta({ nombre: d.faseNombre });
  const cambio = (["asunto", "cuerpo", "boton"] as const).some((c) => texto[c].trim() !== guardada.texto[c].trim()), dice = fraseRara(clave, texto);
  const asunto = armarCorreo(clave, guardada.texto, { ...EJEMPLO, ...(d.plantilla.fecha ? { "fecha límite": d.plantilla.fecha } : {}) }, { para: "" }, "").asunto;
  const sinCiudad = d.rutaFase === "/admin/seleccion/contratos";
  const ir = (p: number) => { setError(""); setPaso(p); };
  const escrito = numero.replace(/[\s.,]/g, ""), coincide = escrito === String(van), tandas = Math.max(1, Math.ceil(van / tanda));

  async function hacer(f: () => Promise<string | null>) {
    setOcupado(true); setError("");
    const e = await f();
    setOcupado(false);
    if (e) setError(e);
  }
  const guardar = () => cambio ? hacer(async () => {
    const r = await pedir<{ version: number }>("plantilla", { clave, version: guardada.version, texto });
    if (!r.ok) return r.mensaje;
    setGuardada({ texto, version: r.datos.version }); setPrueba((p) => p && { ...p, vigente: false }); ir(3);
    return null;
  }) : ir(3);
  const probar = () => hacer(async () => {
    const r = await pedir<{ en: string }>("prueba", { clave, version: guardada.version });
    if (!r.ok) return r.mensaje;
    setPrueba({ en: r.datos.en, vigente: true });
    return null;
  });
  const enviar = () => hacer(async () => {
    const r = await pedir("envio", { accion: "iniciar", clave, version: guardada.version, quienes: "pendientes", cuantos: van });
    if (!r.ok) { router.refresh(); return r.mensaje; }
    router.push(rutaSeguir(clave));
    return null;
  });

  const atras = <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => ir(paso - 1)}><ArrowLeft />Atrás</button>;
  const falla = error ? <div className="aviso-err" role="alert"><CircleAlert /><span>{error}</span></div> : null;
  return (
    <>
      <Link className="d-volver" href="/admin/correos"><ArrowLeft />Volver a Envíos</Link>
      <div className="t-cab"><div><h1>Preparar envío</h1><p>{d.plantilla.nombre}</p></div></div>
      <ol className="co-pasos" aria-label="Pasos del envío">{PASOS.map((p, i) => <li key={p} className={paso === i + 1 ? "is-on" : paso > i + 1 ? "hecho" : undefined} aria-current={paso === i + 1 ? "step" : undefined}><span>{paso > i + 1 ? <Check aria-label="Listo" /> : i + 1}</span><span className="co-paso-t">{p}</span></li>)}</ol>

      {paso === 1 ? (
        <section className="caja co-caja" aria-label="Destinatarios">
          <h2 className="solo-lector" tabIndex={-1} ref={titulo}>Destinatarios</h2>
          <div className="co-cuerpo">
            <div className="co-dos">
              <label className="campo"><span className="lbl">Fase</span><select className="input input-sm" value={partes(clave).fase} onChange={(e) => { const f = opciones.find((x) => x.id === e.target.value)!; router.push(rutaPreparar((f.claves.find((c) => c.grupo === grupo) ?? f.claves[0]!).clave)); }}>{opciones.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}</select></label>
              <label className="campo"><span className="lbl">A quiénes</span><select className="input input-sm" value={clave} onChange={(e) => router.push(rutaPreparar(e.target.value as Clave))}>{opciones.find((f) => f.id === partes(clave).fase)?.claves.map((c) => <option key={c.clave} value={c.clave}>{detalleGrupo(c.clave)}</option>)}</select></label>
            </div>
            {!d.decidido ? (
              <div className="d-alerta co-aviso" role="note"><Lock /><div><b>{sinCiudad ? "Todavía no hay ciudades confirmadas" : `${fase} aún no está confirmada`}</b><p>{sinCiudad ? "Este correo sale cuando se confirma la selección final de una ciudad." : d.rutaFase ? "Todavía no se sabe quién pasa. Confírmala en Selección y vuelve aquí." : "Todavía no se sabe quién pasa. Este correo se podrá enviar cuando su pantalla de Selección esté lista."}</p></div>{d.rutaFase ? <Link className="btn btn-borde" href={d.rutaFase}>Ir a {sinCiudad ? "Contratos" : fase}</Link> : null}</div>
            ) : d.bloqueo ? <div className="d-alerta co-aviso" role="note"><TriangleAlert /><div><b>{d.bloqueo.titulo}</b><p>{d.bloqueo.detalle}</p></div>{d.bloqueo.enlace ? <Link className="btn btn-borde" href={d.bloqueo.enlace.href}>{d.bloqueo.enlace.texto}</Link> : null}</div> : null}
            {d.ya || enCurso ? <div className="aviso-info co-aviso" role="note"><Mail /><div><b>{enCurso ? "Este envío ya está en curso" : van ? `${personas(d.ya)} ya ${d.ya === 1 ? "está" : "están"} en el seguimiento` : "No queda nadie por recibir este correo"}</b><p>{enCurso ? "Síguelo o reanúdalo desde su seguimiento." : van ? `No se les repite. Solo sale para ${personas(van)}.` : "Si a alguien no le salió, inténtalo otra vez desde el seguimiento."}</p></div><Link className="btn btn-borde" href={rutaSeguir(clave)}>Ver seguimiento</Link></div> : null}
            {d.decidido ? <div><p className="co-cuantos"><b>{n(van)}</b> {grupo === "acu" ? (van === 1 ? "acudiente recibe el correo" : "acudientes reciben el correo") : van === 1 ? "persona recibe el correo" : "personas reciben el correo"}</p><p className="ayuda">{partes(clave).fase === "f5" ? "Según ZapSign en este momento. Quien ya firmó no recibe el recordatorio." : grupo === "rec" ? "Sale de lo que cada persona tiene pendiente." : `Sale de la decisión de ${fase}. Para cambiarla, ve a Selección.`}</p></div> : null}
          </div>
          {d.decidido ? (
            <div className="co-dos co-listas">
              <div><h2>Por ciudad</h2>
                {d.ciudades.length ? <table className="tbl co-ciudades"><thead><tr><th scope="col">Ciudad</th><th scope="col" className="co-num">Reciben</th><th scope="col" className="co-num">Por fuera</th></tr></thead><tbody>{d.ciudades.map((c) => <tr key={`${c.pais}|${c.nombre}`}><td>{c.nombre}<div className="sub-celda">{NOMBRE_PAIS[c.pais]}</div></td><td className="co-num"><b>{n(c.reciben)}</b></td><td className="co-num">{n(c.fuera)}</td></tr>)}</tbody></table> : <p className="co-nota">Por ahora no hay nadie en este grupo.</p>}</div>
              <div><h2>{n(fuera)} {fuera === 1 ? "queda" : "quedan"} por fuera</h2>
                {d.fuera.length ? d.fuera.map((f, i) => <button key={f.motivo} type="button" className="co-fuera" aria-label={`Ver quiénes: ${f.motivo}`} onClick={() => setVer(i)}><span>{f.motivo}</span><b>{n(f.total)}</b><ChevronRight /></button>) : <p className="co-nota">Todo el grupo recibe el correo.</p>}</div>
            </div>
          ) : null}
          <div className="co-pie"><Link className="btn btn-texto" href="/admin/correos">Cancelar</Link><button type="button" className="btn btn-primario" disabled={!d.decidido || !van || enCurso || Boolean(d.bloqueo)} onClick={() => ir(2)}>Continuar</button></div>
        </section>
      ) : paso === 2 ? (
        <section className="caja co-caja" aria-label="Mensaje">
          <h2 className="solo-lector" tabIndex={-1} ref={titulo}>Mensaje</h2>
          <div className="co-cuerpo">
            {falla}
            {dice ? <div className="d-alerta" role="status"><TriangleAlert /><div><b>El texto dice «{dice}»</b><br />{grupo === "no" ? "Lo van a recibir personas que no pasan. Léelo otra vez antes de seguir." : "Lo va a recibir gente que sí pasa. Léelo otra vez antes de seguir."}</div></div> : null}
            <div className="co-dos co-ancho"><div className="co-editor"><EditorTexto clave={clave} texto={texto} alCambiar={setTexto} ocupado={ocupado} /><p className="ayuda">Los cambios se guardan en la plantilla.</p></div><VistaPrevia clave={clave} texto={texto} fecha={d.plantilla.fecha} /></div>
          </div>
          <div className="co-pie">{atras}<button type="button" className="btn btn-primario" disabled={ocupado || Boolean(errorTexto(clave, texto))} onClick={() => void guardar()}>{ocupado ? <><LoaderCircle className="giro" />Guardando…</> : cambio ? "Guardar y continuar" : "Continuar"}</button></div>
        </section>
      ) : paso === 3 ? (
        <section className="caja co-caja co-angosta-c" aria-label="Prueba">
          <div className="co-cuerpo">
            <div><h2 tabIndex={-1} ref={titulo}>Envíate una prueba</h2><p className="co-p">Es obligatoria. Así ves el correo como llega de verdad, antes de que lo reciba alguien más.</p></div>
            <dl className="co-datos"><div><dt>Llega a</dt><dd>{miCorreo ?? "Tu usuario no tiene correo"}</dd></div><div><dt>Asunto</dt><dd>[Prueba] {asunto}</dd></div></dl>
            {!miCorreo ? <div className="d-alerta co-aviso" role="note"><TriangleAlert /><div><b>Tu usuario no tiene correo</b><p>Agrégalo para recibir la prueba.</p></div><Link className="btn btn-borde" href="/admin/usuarios">Ir a Usuarios</Link></div> : null}
            {falla}
            {prueba && !prueba.vigente ? <div className="d-alerta" role="status"><RefreshCw /><div><b>El mensaje cambió después de la última prueba</b><br />Envía otra para poder seguir.</div></div> : null}
            {prueba?.vigente ? <div className="aviso-panel ok co-listo" role="status"><CircleCheck /><div><b>La prueba salió</b><br />{prueba.en} Ábrela en el correo y revisa que todo se lea bien. Si no aparece, mira la carpeta de no deseados.</div></div> : null}
          </div>
          <div className="co-pie">{atras}<div className="co-botones"><button type="button" className={prueba?.vigente ? "btn btn-borde" : "btn btn-primario"} disabled={ocupado || !miCorreo} onClick={() => void probar()}>{ocupado ? <LoaderCircle className="giro" /> : <Send />}{ocupado ? "Enviando…" : prueba?.vigente ? "Enviar otra" : "Enviar prueba"}</button>
            {prueba?.vigente ? <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => ir(4)}>Continuar</button> : null}</div></div>
        </section>
      ) : (
        <section className="caja co-caja co-angosta-c" aria-label="Confirmar el envío">
          <div className="co-cuerpo">
            <h2 tabIndex={-1} ref={titulo}>Revisa y envía</h2>
            <dl className="co-datos">{([["Fase", d.faseNombre], ["Destinatarios", detalleGrupo(clave)], ["Reciben el correo", n(van)], ["Quedan por fuera", n(fuera)], ["Asunto", asunto], ["Prueba", prueba?.en ?? "Sin enviar"], ["Salida", tandas === 1 ? "En una sola tanda" : `En unas ${n(tandas)} tandas de hasta ${tanda}`]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <div className="d-alerta" role="note"><TriangleAlert /><div><b>{grupo === "no" ? "Es un resultado que no se puede retirar." : "Un correo enviado no se puede retirar."}</b><br />Revisa el grupo y el asunto una última vez. Mientras sale, deja abierta la página que sigue.</div></div>
            <label className="campo co-confirmar"><span className="lbl">Para confirmar, escribe cuántos lo reciben: {n(van)}</span><input className="input" inputMode="numeric" autoComplete="off" value={numero} disabled={ocupado} aria-invalid={Boolean(escrito) && !coincide && escrito.length >= String(van).length} onChange={(e) => setNumero(e.target.value)} />
              {escrito && !coincide && escrito.length >= String(van).length ? <span className="err" role="status">No coincide. Son {n(van)}.</span> : null}</label>
            {falla}
          </div>
          <div className="co-pie">{atras}<button type="button" className="btn btn-primario" disabled={ocupado || !coincide || !van || !prueba?.vigente || enCurso} onClick={() => void enviar()}>{ocupado ? <LoaderCircle className="giro" /> : <Send />}{ocupado ? "Enviando…" : "Enviar"}</button></div>
        </section>
      )}

      {ver !== null && d.fuera[ver] ? (
        <Cajon abierto alCerrar={() => setVer(null)} cerrarFuera etiquetaCerrar="Cerrar" titulo={<h2>Quedan por fuera</h2>}>
          <div><b>{d.fuera[ver].motivo}</b><p className="ayuda">{personas(d.fuera[ver].total)}.{d.fuera[ver].total > d.fuera[ver].personas.length ? ` Aquí ves las primeras ${d.fuera[ver].personas.length}.` : ""}</p></div>
          <ul className="co-quienes">{d.fuera[ver].personas.map((p) => <li key={p.id}><b>{p.nombre}</b><span className="sub-celda">{p.radicado} · {p.ciudad}</span></li>)}</ul>
        </Cajon>
      ) : null}
    </>
  );
}
