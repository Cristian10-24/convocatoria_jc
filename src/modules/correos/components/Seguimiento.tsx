"use client";
// Seguimiento de un envío (diseño aprobado, dic. 2026). Mientras está «Enviando», esta página pide una tanda tras otra: si se
// cierra, el envío se detiene y se puede reanudar después. Nadie recibe el correo dos veces.
import { ArrowLeft, CircleAlert, CircleCheck, LoaderCircle, Pause, Pencil, Play, RefreshCw, Save, Send, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import BarraFiltros, { type ValoresFiltros } from "@/shared/ui/panel/BarraFiltros";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import { ESTADO, MOTIVO, n, personas, type Motivo } from "../reglas";
import type { AvanceTanda, NoSalio, Seguimiento as Datos } from "../service";
import { coincide } from "./buscar";
import { rutaPreparar } from "./Envios";
import { pedir } from "./peticion";
import { EditarPlantilla } from "./Plantillas";
import "./correos.css";

const ESPERA_MS = 5_000, REFRESCO_MS = 10_000, VISIBLES = 50, TANDAS = 6;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
export default function Seguimiento({ d }: { d: Datos }) {
  const router = useRouter(), { clave, lote, cifras } = d, enviando = d.estado === "enviando";
  const [error, setError] = useState(""), [aviso, setAviso] = useState(""), [ocupado, setOcupado] = useState(false), [reintentar, setReintentar] = useState(false), [mensaje, setMensaje] = useState(false);
  const [corrige, setCorrige] = useState<NoSalio | null>(null), [filtros, setFiltros] = useState<ValoresFiltros>({}), [mas, setMas] = useState(false), [tandas, setTandas] = useState(false);

  useEffect(() => {
    if (!enviando || !lote) return;
    let activo = true;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    // Una tanda tarda cerca de medio minuto: entre una y otra, las cifras también avanzan.
    const reloj = setInterval(() => router.refresh(), REFRESCO_MS);
    void (async () => {
      for (let fallos = 0; activo; ) {
        const r = await pedir<{ ocupado: true } | ({ ocupado: false } & AvanceTanda)>("envio", { accion: "tanda", clave, lote });
        // Se pausó con la tanda en marcha: falta mostrar los últimos que salieron.
        if (!activo) { router.refresh(); return; }
        if (!r.ok) {
          // Un corte de conexión no detiene el envío a la primera.
          if (++fallos < 3) { await esperar(ESPERA_MS); continue; }
          setError(`${r.mensaje} Los correos que ya salieron no se repiten.`);
          router.refresh();
          return;
        }
        fallos = 0;
        if (r.datos.ocupado) { await esperar(ESPERA_MS); router.refresh(); continue; }
        if (r.datos.detenido) setError("Detuvimos el envío. Varios correos seguidos fallaron, así que el problema puede ser del servicio de correo. Reanúdalo en unos minutos.");
        router.refresh();
        if (r.datos.estado !== "enviando") return;
      }
    })();
    return () => { activo = false; clearInterval(reloj); window.removeEventListener("beforeunload", avisar); };
  }, [enviando, clave, lote, router]);

  async function hacer(cuerpo: object, listo: string): Promise<boolean> {
    setOcupado(true); setError(""); setAviso("");
    const r = await pedir("envio", { clave, ...cuerpo });
    setOcupado(false);
    if (r.ok) setAviso(listo); else setError(r.mensaje);
    router.refresh();
    return r.ok;
  }
  const hechos = cifras.enviados + cifras.fallidos, pc = cifras.total ? Math.floor((hechos / cifras.total) * 100) : 0, corregir = d.noSalieron.length - d.reintentables;
  const lista = d.noSalieron.filter((x) => (!filtros.motivo || x.motivo === filtros.motivo) && (!filtros.sigue || (filtros.sigue === "corregir") === x.corregir) && (!filtros.ciudad || x.ciudad === filtros.ciudad) && coincide(filtros.q, x.nombre, x.radicado, x.para));
  const vistas = tandas ? d.tandas : d.tandas.slice(-TANDAS), terminado = !enviando && d.estado !== "pausado";
  return (
    <>
      <Link className="d-volver" href="/admin/correos"><ArrowLeft />Volver a Envíos</Link>
      <div className="t-cab"><div><h1>{d.nombre}</h1><p>{d.asunto}</p></div>
        <div className="co-botones"><button type="button" className="btn btn-borde" onClick={() => setMensaje(true)}>Ver el mensaje</button>
          {enviando ? <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void hacer({ accion: "pausar", lote }, "Pausaste el envío. Pueden terminar de salir unos pocos que ya iban en camino. Los demás esperan hasta que lo reanudes.")}><Pause />Pausar envío</button>
            : d.estado === "pausado" ? <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void hacer({ accion: "reanudar", lote }, "El envío sigue desde donde quedó.")}><Play />Reanudar envío</button>
            : cifras.pendientes && !d.bloqueo ? <Link className="btn btn-primario" href={rutaPreparar(clave)}><Send />Preparar envío</Link>
            : d.reintentables ? <button type="button" className="btn btn-primario" disabled={Boolean(d.bloqueo)} onClick={() => { setError(""); setReintentar(true); }}><RefreshCw />Intentar otra vez ({n(d.reintentables)})</button> : null}</div></div>
      {error ? <div className="aviso-err" role="alert"><CircleAlert /><span>{error}</span></div> : null}
      {aviso ? <div className="aviso-panel ok" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{aviso}</span></div><button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={() => setAviso("")}><X /></button></div> : null}
      {enviando && !error ? <div className="aviso-info" role="status"><LoaderCircle className="giro" /><span><b>Enviando correos.</b> Deja esta página abierta hasta que termine. Si la cierras, el envío se detiene y después sigues con quienes falten.</span></div> : null}

      <section className="caja co-caja" aria-label="Avance del envío">
        <div className="co-cuerpo co-avance"><div><span className={ESTADO[d.estado].clase}>{ESTADO[d.estado].nombre}</span><b>{n(hechos)} de {n(cifras.total)}</b><span className="sub-celda">{pc} %</span></div>
          <span className="sub-celda">{d.inicio ? `Último envío: ${d.inicio.en}, por ${d.inicio.por}` : clave === "f1-si" && hechos ? "Se envió desde Accesos" : clave === "f1-rec" && hechos ? "Se envió desde Incompletas" : "Todavía no empieza"}</span>
          <div className="co-riel" role="progressbar" aria-label="Avance del envío" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pc} aria-valuetext={`${n(hechos)} de ${n(cifras.total)}`}><span style={{ width: `${pc}%` }} /></div></div>
        <dl className="co-cifras">{([["Destinatarios", cifras.total, ""], ["Enviados", cifras.enviados, "bien"], ["No salieron", cifras.fallidos, "mal"], ["Pendientes", cifras.pendientes, "pend"]] as const).map(([k, v, c]) => <div key={k} className={v ? c : undefined}><dt>{k}</dt><dd>{n(v)}</dd></div>)}</dl>
      </section>
      <p className="ayuda">«Enviado» quiere decir que el servicio de correo lo recibió. Si después rebota porque el buzón está lleno o no existe, aquí no se ve todavía.</p>

      <section className="co-seccion" aria-label="Correos que no salieron">
        <div><h2>No salieron</h2><p className="co-p">{d.noSalieron.length ? [d.reintentables ? `${n(d.reintentables)} se ${d.reintentables === 1 ? "puede" : "pueden"} intentar otra vez.` : "", corregir ? `${n(corregir)} ${corregir === 1 ? "necesita" : "necesitan"} otra dirección.` : "", !terminado && d.reintentables ? "Podrás intentarlo cuando termine el envío." : ""].filter(Boolean).join(" ") : "Hasta ahora ninguno ha fallado."}</p></div>
        {d.noSalieron.length ? (
          <>
            <BarraFiltros valores={filtros} alCambiar={(v) => { setFiltros(v); setMas(false); }} cuenta={lista.length} unidad={["correo", "correos"]} busca={{ nombre: "q", placeholder: "Nombre, número o correo" }} grupos={[{ titulo: "Correo que no salió", campos: [
              { nombre: "motivo", etiqueta: "Motivo", tipo: "lista", opciones: (Object.keys(MOTIVO) as Motivo[]).map((m) => ({ id: m, nombre: MOTIVO[m] })) },
              { nombre: "sigue", etiqueta: "Qué sigue", tipo: "lista", opciones: [{ id: "otra", nombre: "Se puede intentar otra vez" }, { id: "corregir", nombre: "Falta corregir la dirección" }] },
              { nombre: "ciudad", etiqueta: "Ciudad", tipo: "lista", opciones: [...new Set(d.noSalieron.map((x) => x.ciudad))].sort((a, b) => a.localeCompare(b, "es")).map((c) => ({ id: c, nombre: c })) },
            ] }]} />
            <div className="caja tb-caja">{lista.length ? <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de correos que no salieron"><table className="tbl tb">
              <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col">Correo</th><th scope="col">Motivo</th><th scope="col">Qué sigue</th><th scope="col"><span className="solo-lector">Corregir</span></th></tr></thead>
              <tbody>{lista.slice(0, mas ? undefined : VISIBLES).map((x) => (
                <tr key={x.id}><td className="tb-pri"><b>{x.nombre}</b><div className="sub-celda">{x.radicado}</div></td><td>{x.ciudad}<div className="sub-celda">{NOMBRE_PAIS[x.pais]}</div></td><td className="co-correo">{x.para}</td><td>{MOTIVO[x.motivo]}</td>
                  <td><span className={x.corregir ? "chip c-mal" : "chip c-alerta"}>{x.corregir ? "Falta corregir" : "Se puede intentar otra vez"}</span></td>
                  <td className="tb-fin">{x.editable ? <button type="button" className="btn-ico" aria-label={`Corregir el correo de ${x.nombre}`} title="Corregir el correo" onClick={() => setCorrige(x)}><Pencil /></button> : null}</td></tr>
              ))}</tbody></table></div> : <p className="tb-vacio">Ningún correo coincide. Prueba con otra palabra o quita los filtros.</p>}
              {lista.length > VISIBLES && !mas ? <div className="tb-pie"><span>Aquí ves {VISIBLES} de {n(lista.length)}</span><button type="button" className="btn btn-texto" onClick={() => setMas(true)}>Ver todos</button></div> : null}</div>
          </>
        ) : null}
      </section>

      {d.tandas.length ? (
        <section className="caja tb-caja" aria-label="Tandas">
          <div className="tb-cab"><h2>Tandas del último envío</h2>{d.tandas.length > TANDAS ? <button type="button" className="btn btn-texto" onClick={() => setTandas(!tandas)}>{tandas ? "Ver menos" : `Ver las ${n(d.tandas.length)}`}</button> : null}</div>
          <table className="tbl tb"><thead><tr><th scope="col">Tanda</th><th scope="col">Hora</th><th scope="col" className="co-num">Enviados</th><th scope="col" className="co-num">No salieron</th></tr></thead>
            <tbody>{vistas.map((t) => <tr key={t.n}><td className="tb-pri"><b>Tanda {t.n}</b></td><td>{t.en}</td><td className="co-num"><span className="tb-et">Enviados: </span>{n(t.enviados)}</td><td className="co-num"><span className="tb-et">No salieron: </span>{n(t.fallidos)}</td></tr>)}</tbody></table>
        </section>
      ) : null}

      {reintentar ? <Confirmacion titulo={`¿Enviar otra vez a ${personas(d.reintentables)}?`} texto={`Solo se les envía a quienes no les salió.${corregir ? ` ${personas(corregir)} ${corregir === 1 ? "queda" : "quedan"} por fuera hasta que corrijas su dirección.` : ""}`} boton="Enviar" icono={<Send />} ocupado={ocupado} error={error} alCerrar={() => { setError(""); setReintentar(false); }}
        alConfirmar={() => void hacer({ accion: "iniciar", version: d.plantilla.version, quienes: "fallidos", cuantos: d.reintentables }, "Empezó el envío a quienes no les había salido.").then((ok) => { if (ok) setReintentar(false); })} /> : null}
      {mensaje ? <EditarPlantilla p={d.plantilla} alCerrar={() => setMensaje(false)} alGuardar={(t) => { setAviso(t); setMensaje(false); router.refresh(); }} /> : null}
      {corrige ? <Corregir x={corrige} clave={clave} acudiente={d.grupo === "acu"} alCerrar={() => setCorrige(null)} alGuardar={() => { setError(""); setAviso(`Corregiste el correo de ${corrige.nombre}. Ya se puede intentar otra vez.`); setCorrige(null); router.refresh(); }} /> : null}
    </>
  );
}

function Corregir({ x, clave, acudiente, alCerrar, alGuardar }: { x: NoSalio; clave: string; acudiente: boolean; alCerrar: () => void; alGuardar: () => void }) {
  const [correo, setCorreo] = useState(x.para), [error, setError] = useState(""), [ocupado, setOcupado] = useState(false);
  async function guardar() {
    setOcupado(true); setError("");
    const r = await pedir("corregir", { clave, id: x.id, correo });
    setOcupado(false);
    if (r.ok) alGuardar(); else setError(r.mensaje);
  }
  return (
    <Cajon abierto alCerrar={alCerrar} etiquetaCerrar="Cerrar sin guardar" titulo={<h2>Corregir el correo</h2>}
      pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={alCerrar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado || !correo.trim()} onClick={() => void guardar()}>{ocupado ? <LoaderCircle className="giro" /> : <Save />}{ocupado ? "Guardando…" : "Guardar correo"}</button></>}>
      <div className="co-quien"><b>{x.nombre}</b><span className="sub-celda">{x.radicado} · {x.ciudad}</span></div>
      <div className="aviso-err"><CircleAlert /><span className="co-correo"><b>{MOTIVO[x.motivo]}</b><br />{x.para}</span></div>
      <label className="campo"><span className="lbl">{acudiente ? "Correo correcto del acudiente" : "Correo correcto"}</span><input type="email" className="input input-sm" autoComplete="off" value={correo} disabled={ocupado} aria-invalid={Boolean(error)} onChange={(e) => { setCorreo(e.target.value); setError(""); }} />{error ? <span className="err" role="alert">{error}</span> : null}</label>
      <p className="co-p">Confírmalo con la persona antes de cambiarlo. También cambia en su inscripción, y queda en el historial.</p>
    </Cajon>
  );
}
