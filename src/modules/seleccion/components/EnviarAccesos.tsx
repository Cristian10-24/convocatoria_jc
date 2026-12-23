"use client";
// Enviar el correo con usuario, contraseña y enlace. El servidor envía por tandas y este panel pide la siguiente hasta
// terminar: si se cierra, lo que falta queda «Por enviar» y se sigue después.
import { ArrowRight, CircleCheck, Info, LoaderCircle, Mail, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import { cuantas, formatoNumero } from "../fase1/config";
import { IMPEDIMENTO, type Impedimento } from "../fase2/config";
import type { Tanda } from "../fase2/envio";
import { textoError } from "./peticiones";

export type MuestraCorreo = { asunto: string; html: string };
type Props = { con: number; faltan: number; impedimento: Impedimento | null; muestra: MuestraCorreo; alCerrar: () => void };
type Marcha = { enviados: number; fallidos: number; quedan: number; fin: "" | "listo" | "detenido" | "error"; mensaje?: string };
const n = (x: number) => formatoNumero.format(x);

export default function EnviarAccesos({ con, faltan, impedimento, muestra, alCerrar }: Props) {
  // Lo que había al abrir: mientras se envía, la página de atrás no se vuelve a leer.
  const [total] = useState({ falta: faltan, todas: con });
  const [quienes, setQuienes] = useState<"falta" | "todas">(faltan ? "falta" : "todas");
  const [confirma, setConfirma] = useState(false);
  const [m, setM] = useState<Marcha | null>(null);
  const activo = useRef(true), lote = useRef("");
  const enviando = Boolean(m && !m.fin), cuenta = total[quienes];

  useEffect(() => { activo.current = true; return () => { activo.current = false; }; }, []);
  useEffect(() => {
    if (!enviando) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [enviando]);

  async function enviar(seguir?: Marcha) {
    setConfirma(false);
    // El mismo lote al reintentar: a nadie le llega dos veces en un envío.
    if (!seguir) lote.current = crypto.randomUUID();
    const t = { enviados: seguir?.enviados ?? 0, fallidos: seguir?.fallidos ?? 0, quedan: seguir?.quedan ?? cuenta };
    setM({ ...t, fin: "" });
    while (activo.current) {
      try {
        const res = await fetch("/api/admin/seleccion/accesos/correo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quienes, lote: lote.current }), credentials: "same-origin" });
        const r = (await res.json().catch(() => ({}))) as Tanda & { mensaje?: string };
        if (!res.ok) return setM({ ...t, fin: "error", mensaje: r.mensaje ?? textoError(res.status) });
        t.enviados += r.enviados; t.fallidos += r.fallidos; t.quedan = r.quedan;
        if (r.detenido || !r.quedan) return setM({ ...t, fin: r.detenido ? "detenido" : "listo" });
        setM({ ...t, fin: "" });
      } catch {
        return setM({ ...t, fin: "error", mensaje: textoError(0) });
      }
    }
  }

  const hechos = m ? m.enviados + m.fallidos : 0;
  return (
    <>
      <Cajon abierto alCerrar={alCerrar} titulo={<h2>Enviar el correo con el acceso</h2>} etiquetaCerrar={enviando ? "Detener y cerrar" : "Cerrar"} clase="cajon-lista"
        pie={!m ? <><button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={!cuenta || Boolean(impedimento)} onClick={() => setConfirma(true)}><ArrowRight />Revisar envío a {n(cuenta)}</button></>
          : enviando ? <button type="button" className="btn btn-borde" onClick={alCerrar}>Detener</button>
          : <>{m.fin !== "listo" ? <button type="button" className="btn btn-borde" onClick={() => void enviar(m)}>Seguir enviando</button> : null}<button type="button" className="btn btn-primario" onClick={alCerrar}>Ver la lista</button></>}>
        {m ? (
          <>
            {m.fin === "error" ? <div className="aviso-err" role="alert"><TriangleAlert /><span><b>El envío se interrumpió.</b> {m.mensaje} Los correos que ya salieron no se repiten.</span></div>
              : m.fin === "detenido" ? <div className="aviso-err" role="alert"><TriangleAlert /><span><b>Detuvimos el envío.</b> Varios correos seguidos fallaron, así que el problema puede ser del servicio de correo. Inténtalo otra vez en unos minutos.</span></div>
              : m.fin ? <h3 className="se-listo" role="status"><CircleCheck />{m.fallidos ? "Terminó el envío" : "Listo, enviamos los correos"}</h3>
              : <div className="aviso-info" role="status"><LoaderCircle className="giro" /><span><b>Enviando correos.</b> Deja esta página abierta hasta que termine. Si la cierras, sigues después con quienes falten.</span></div>}
            <div><div className="f2-riel" role="progressbar" aria-label="Avance del envío" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((hechos / Math.max(1, hechos + m.quedan)) * 100)}><span style={{ width: `${(hechos / Math.max(1, hechos + m.quedan)) * 100}%` }} /></div></div>
            <dl className="se-acceso"><div><dt>Enviados</dt><dd>{n(m.enviados)}</dd></div><div><dt>No salieron</dt><dd>{n(m.fallidos)}</dd></div><div><dt>Faltan</dt><dd>{n(m.quedan)}</dd></div></dl>
            {m.fin && m.fallidos ? <p className="ayuda">Los que no salieron quedan como «No entregado». <Link href="/admin/seleccion/fase-2?vista=accesos&envio=fallido" onClick={alCerrar}>Verlos en la lista</Link></p> : null}
          </>
        ) : (
          <>
            {impedimento ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>Todavía no se puede enviar</b><p className="se-p">{IMPEDIMENTO[impedimento]}</p></div></div> : null}
            <fieldset className="se-campo"><legend>¿A quiénes?</legend><div className="se-opciones">
              {([["falta", "Quienes tienen acceso y no han recibido el correo"], ["todas", "Todas las personas con acceso"]] as const).map(([id, texto]) => (
                <label key={id} className={quienes === id ? "se-opcion elegida" : "se-opcion"}><input type="radio" name="aquien" checked={quienes === id} onChange={() => setQuienes(id)} /><b>{texto}</b><span className="se-suave">{cuantas(total[id])}</span></label>
              ))}</div></fieldset>
            {quienes === "todas" && total.todas > total.falta ? <p className="ayuda">{cuantas(total.todas - total.falta)} lo {total.todas - total.falta === 1 ? "recibirá" : "recibirán"} otra vez.</p> : null}
            <section aria-label="Vista previa del correo"><h3 className="se-h3">Así llega el correo</h3>
              <div className="f2-correo"><div>De: Jóvenes creaTIvos<br /><b>{muestra.asunto}</b></div><iframe title="Vista previa del correo, con datos de ejemplo" srcDoc={muestra.html} sandbox="" loading="lazy" /></div></section>
            <div className="aviso-info"><Info /><span>El usuario y la contraseña van solo en este correo. Si la persona lo pierde, puede pedirlo otra vez desde su página.</span></div>
          </>
        )}
      </Cajon>
      {confirma ? <Confirmacion titulo={`¿Enviar el correo a ${cuantas(cuenta)}?`} texto="Cada persona recibe su propio usuario y su contraseña. Un correo enviado no se puede recoger." icono={<Mail />} boton={`Enviar ${n(cuenta)} ${cuenta === 1 ? "correo" : "correos"}`} alConfirmar={() => void enviar()} alCerrar={() => setConfirma(false)} /> : null}
    </>
  );
}
