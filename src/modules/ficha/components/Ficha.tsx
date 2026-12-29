// Ficha de una persona inscrita (diseño aprobado, dic. 2026): su recorrido por las fases y, en pestañas, sus datos, la fase 2,
// la entrevista, el contrato, los correos y los comentarios del equipo.
import { ArrowLeft, CalendarClock, CircleCheck, CircleDashed, CircleX, ClipboardList, Clock, FileText, MessageSquare, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import type { Comentario } from "../comentarios";
import { enlaceFicha, NOMBRE_PESTANA, ORIGENES, PESTANAS, type Origen, type Pestana } from "../config";
import { frase, iniciales } from "../textos";
import type { DatosFicha, Paso } from "../tipos";
import Comentar from "./Comentar";
import CorreosFicha from "./CorreosFicha";
import "../ficha.css";

type Props = { ficha: DatosFicha; comentarios: Comentario[]; ver: Pestana; de: Origen };

const ICONO: Record<Paso["estado"], LucideIcon> = { ok: CircleCheck, no: CircleX, curso: Clock, espera: Clock, nada: CircleDashed };

export default function Ficha({ ficha: f, comentarios, ver, de }: Props) {
  const ultimo = f.pasos.findLast((p) => p.estado !== "nada");
  return (
    <>
      <Link className="d-volver" href={ORIGENES[de].href}><ArrowLeft />{ORIGENES[de].texto}</Link>
      <div className="t-cab h-cab">
        <div>
          <h1>{f.nombre}</h1>
          <div className="h-chips">
            <span className={f.chip.clase}>{f.chip.texto}</span>
            {f.menor ? <span className="chip c-info">Menor de edad</span> : null}
            {f.repetida ? <Link className="chip c-alerta" href={`/admin/duplicados/${f.id}`} title="Ver con cuál se repite">Repetida</Link> : null}
          </div>
          <p>{f.radicado} · {f.lugar} · {f.edad}</p>
        </div>
        {f.editar ?? (f.comenta && ver !== "comentarios" ? <Link className="btn btn-primario" href={enlaceFicha(f.id, "comentarios", de)}><MessageSquare />Comentar</Link> : null)}
      </div>

      {f.fuera ? (
        <div className="aviso-err" role="note">
          <CircleX />
          <div>
            <b>No pasó {f.fuera.fase}</b>
            <p>{frase(f.fuera.motivo || "No cumplió lo que pide la fase")} Lo decidió {f.fuera.quien} el {frase(f.fuera.fecha)}</p>
            <p>Su participación terminó ahí. Sus datos y respuestas se conservan.</p>
          </div>
        </div>
      ) : f.alertas.length ? (
        <div className="d-alerta" role="note">
          <TriangleAlert />
          <div><b>{f.alertas.length === 1 ? "Una alerta" : `${f.alertas.length} alertas`}</b><p>{f.alertas.map(frase).join(" ")}</p></div>
        </div>
      ) : null}

      <section className="caja tb-caja" aria-labelledby="h-recorrido">
        <h2 id="h-recorrido" className="h-caja h-titulo">Recorrido en la convocatoria</h2>
        <ol className="h-linea">
          {f.pasos.map((p) => {
            const Icono = ICONO[p.estado];
            return (
              <li key={p.id} className={`es-${p.estado}`} aria-current={p === ultimo ? "step" : undefined}>
                <small>{p.nombre}</small>
                <b><Icono /><span>{p.resultado}</span></b>
                {p.puntos ? <span className="h-puntos">{p.puntos}</span> : null}
                {p.motivo ? <span className="h-motivo">{p.motivo}</span> : null}
                {p.fecha ? <small>{p.fecha}</small> : null}
                {p.quien ? <small>Por {p.quien}</small> : null}
              </li>
            );
          })}
        </ol>
      </section>

      {f.acudiente ? (
        <section className="caja h-acudiente" aria-labelledby="h-acudiente">
          <div><h2 id="h-acudiente" className="h-caja">Acudiente</h2>{f.menor ? <small>Es menor de edad. Escríbele también a su acudiente.</small> : null}</div>
          <dl>{f.acudiente.map((x) => <div key={x.nombre}><dt>{x.nombre}</dt><dd>{x.valor}</dd></div>)}</dl>
        </section>
      ) : null}

      <section className="caja tb-caja" aria-label={NOMBRE_PESTANA[ver]}>
        <nav aria-label="Secciones de la ficha">
          <ul className="h-pestanas">
            {PESTANAS.map((p) => (
              <li key={p}>
                <Link href={enlaceFicha(f.id, p, de)} scroll={false} aria-current={p === ver ? "page" : undefined}>
                  {NOMBRE_PESTANA[p]}{p === "comentarios" && comentarios.length ? <span className="h-n">{comentarios.length}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {ver === "datos" ? f.datos
          : ver === "correos" ? <CorreosFicha correos={f.correos} />
            : ver === "comentarios" ? <Comentarios lista={comentarios} id={f.id} comenta={f.comenta} />
              : <Fase ficha={f} ver={ver} />}
      </section>
    </>
  );
}

function Fase({ ficha: f, ver }: { ficha: DatosFicha; ver: "fase2" | "entrevista" | "contrato" }) {
  if (ver === "fase2" && f.fase2) return f.fase2;
  if (ver === "entrevista" && f.entrevista) return f.entrevista;
  const sale = f.fuera ? `Salió en ${f.fuera.fase}, así que no llegó hasta aquí.` : "";
  const hecha = ver === "entrevista" && f.pasos.some((p) => p.id === "f3" && (p.estado === "ok" || p.estado === "no"));
  const [Icono, titulo, detalle] = hecha ? [CalendarClock, "Ya tuvo su entrevista", "Su resultado está en el recorrido, en la parte de arriba."] as const : ver === "fase2" ? [ClipboardList, f.fuera ? "No llegó a la fase 2" : "Todavía no está en la fase 2", sale || "Aquí verás si hizo la prueba, su puntaje y sus respuestas."] as const
    : ver === "entrevista" ? [CalendarClock, f.fuera ? "No tuvo entrevista" : "Todavía no tiene entrevista", sale || `Se agenda cuando pase la fase 2. ${f.entrevistas}`] as const
      : [FileText, f.fuera ? "No tiene contrato" : "Todavía no tiene contrato", sale || `Se prepara cuando tenga un cupo. ${f.contratos}`] as const;
  return <div className="estado"><Icono /><h3 className="h-caja">{titulo}</h3><p className="t-vacio">{detalle.trim()}</p></div>;
}

function Comentarios({ lista, id, comenta }: { lista: Comentario[]; id: string; comenta: boolean }) {
  return (
    <div className="h-comentarios">
      {comenta ? <Comentar id={id} /> : null}
      {lista.length ? (
        <ul>
          {lista.map((c) => (
            <li key={c.id}>
              <span className="h-iniciales" aria-hidden="true">{iniciales(c.por)}</span>
              <div><b>{c.por}</b> <small>{fechaHora(aLocal(c.en, "col"))}</small><p>{c.texto}</p></div>
            </li>
          ))}
        </ul>
      ) : <p className="h-nadie"><MessageSquare />Nadie ha comentado todavía.</p>}
    </div>
  );
}
