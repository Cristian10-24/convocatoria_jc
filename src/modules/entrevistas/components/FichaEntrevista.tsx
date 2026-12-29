// Pestaña «Entrevista» de la ficha. No muestra comentarios ni quién puso cada nota: eso está en la jornada.
import Link from "next/link";
import { ESTADO_PERSONA, mayuscula, NOMBRE_PUESTO, PRINCIPALES, unDecimal } from "../config";
import type { EntrevistaFicha } from "../ficha";
import { RUTA } from "./ruta";
import "./entrevistas.css";

export default function FichaEntrevista({ entrevistas }: { entrevistas: EntrevistaFicha[] }) {
  return entrevistas.map((e) => (
    <section key={e.n} className="en-ficha">
      <div className="en-ficha-t"><h3 className="h-caja">{mayuscula(e.cuando)}</h3><span className={ESTADO_PERSONA[e.estado].clase}>{ESTADO_PERSONA[e.estado].nombre}</span></div>
      <p><Link href={`${RUTA}/${e.n}`}>{e.codigo}</Link>, {e.panel}, turno {e.turno}</p>
      {e.fila.falta ? <p className="en-ama">{e.fila.falta}.</p> : null}
      <dl>
        <div><dt>Puntaje</dt><dd>{e.fila.puntaje === null ? "Sin puntaje" : `${unDecimal(e.fila.puntaje)} de 100`}</dd></div>
        {PRINCIPALES.map((k, i) => <div key={k}><dt>{NOMBRE_PUESTO[k]}</dt><dd>{e.fila.sumas[i] ? `${e.fila.sumas[i]} de 15` : "Sin notas"}</dd></div>)}
        <div><dt>Asistencia</dt><dd>{e.asistio}</dd></div>
        <div><dt>Disponibilidad para clases</dt><dd>{e.fila.dis || "Sin anotar"}</dd></div>
      </dl>
    </section>
  ));
}
