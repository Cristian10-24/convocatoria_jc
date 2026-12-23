// Marco común de las pestañas de la fase 2: título, avisos y pestañas; y los pasos de cada ida y vuelta de archivos.
import { CalendarClock, Check, CircleCheck, Clock, Info, ListChecks, Monitor, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { aLocal, diaDe, fechaHora } from "@/shared/config/calendario";
import { rango } from "@/shared/config/fases";
import { formatoNumero } from "../fase1/config";
import { NOMBRE_VISTA, VISTAS, type Vista } from "../fase2/filtros";
import type { VistaFase2Panel } from "../fase2/service";
import type { Alcance } from "../tipos";
import { SimularFase2 } from "./AccionesFase2";

export const RUTA_FASE2 = "/admin/seleccion/fase-2";
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));

/** `gestiona`: revisa, simula y decide. `archivos`: sube y descarga archivos, y envía los correos. */
export type Permisos2 = { gestiona: boolean; archivos: boolean; exporta: boolean };
/** Lo que recibe cada pestaña. `puede`: gestiona y la fase no está confirmada. */
export type PropsVista = { v: VistaFase2Panel; alcance: Alcance; permisos: Permisos2; puede: boolean };

export function Marco({ activa, v, permisos, puede, acciones, children }: PropsVista & { activa: Vista; acciones?: ReactNode; children: ReactNode }) {
  const decide = activa === "simulacion" || activa === "resultado", falta = permisos.gestiona && !v.confirmada;
  return (
    <>
      <div className="t-cab f2-cab">
        <div><h1>Fase 2</h1><p>Prueba y dos preguntas, {rango(v.dias)}.</p></div>
        {acciones ? <div className="se-acciones">{acciones}</div> : null}
      </div>

      {v.confirmada?.lista ? (
        <div className="aviso-panel ok"><CircleCheck /><div className="aviso-panel-texto"><span><b>Fase 2 confirmada el {cuando(v.confirmada.en)}, por {v.confirmada.por}.</b> Los puntajes, las valoraciones y las decisiones quedaron bloqueados. Todavía no se ha enviado ningún correo con el resultado.</span></div></div>
      ) : v.confirmada ? (
        <div className="aviso-err" role="alert"><TriangleAlert /><span><b>La confirmación quedó a medias.</b> La fase ya está bloqueada, pero falta pasar personas a entrevista. Entra a Resultado y toca «Terminar de confirmar».</span></div>
      ) : null}
      {!permisos.gestiona ? <div className="aviso-info"><Info /><span>Tu rol puede consultar esta fase, sin cambiar valoraciones ni decisiones.</span></div> : null}

      <nav aria-label="Pestañas de la fase 2">
        <ul className="f2-tabs">
          {VISTAS.map((t) => (
            <li key={t}>{v.momento === "antes" && t !== "accesos" ? <span title="Se abre cuando empiece la fase">{NOMBRE_VISTA[t]}<span className="solo-lector"> (se abre cuando empiece la fase)</span></span>
              : <Link href={`${RUTA_FASE2}?vista=${t}`} aria-current={activa === t ? "page" : undefined}>{NOMBRE_VISTA[t]}</Link>}</li>
          ))}
        </ul>
      </nav>

      {v.momento === "antes" ? <div className="aviso-info"><CalendarClock /><span><b>La fase 2 empieza el {diaDe(`${v.dias.inicio}T00:00`)}.</b> Mientras tanto puedes preparar los accesos. Las demás pestañas se abren ese día.</span></div> : null}
      {decide && v.momento === "abierta" && falta ? (
        <div className="d-alerta" role="note"><Clock /><div><b>La fase termina el {cuando(v.cierraEn - 1)}</b><p className="se-p">Puedes simular desde ya. Para confirmar, espera al cierre, importa los últimos resultados y simula otra vez.</p></div></div>
      ) : null}
      {decide && v.viejo ? (
        <div className="d-alerta" role="note"><TriangleAlert /><div className="f2-aviso"><div><b>La simulación ya no está al día</b>
          <p className="se-p">{v.viejo === "regla" ? "Cambió quiénes pasan a entrevista." : "Hay resultados, respuestas o valoraciones nuevas."} Simula otra vez para actualizarla.</p></div>
          {puede && activa === "resultado" ? <SimularFase2 revision={v.revision} sinRegla={!v.regla} otra /> : null}</div></div>
      ) : null}
      {decide && !v.viejo && v.pendientes ? (
        <div className="d-alerta" role="note"><ListChecks /><div className="f2-aviso"><div><b>{v.pendientes === 1 ? "Falta revisar las respuestas de 1 persona que cumple lo demás" : `Falta revisar las respuestas de ${formatoNumero.format(v.pendientes)} personas que cumplen lo demás`}</b>
          <p className="se-p">Sin esa revisión no se puede confirmar, para que nadie quede por fuera porque faltó leer lo que escribió.</p></div>
          <Link className="btn btn-borde" href={`${RUTA_FASE2}?vista=preguntas&valor=por`}>Revisar</Link></div></div>
      ) : null}
      {decide && falta && !v.todosLosPaises ? <div className="aviso-info"><Info /><span>La regla vale para los cuatro países y aquí ves las cifras de los tuyos. La fase la confirma quien tiene los cuatro a cargo.</span></div> : null}
      {decide && falta ? <div className="aviso-info f1-solo-celular"><Monitor /><span>Desde el celular puedes consultar. Para editar, simular o confirmar, abre el panel en un computador.</span></div> : null}
      {children}
    </>
  );
}

export type PasoProceso = { nombre: string; detalle: string; hecho: boolean };
/** Dónde va cada ida y vuelta de archivos. Marca el primer paso que falta. */
export function Proceso({ numero, titulo, pasos }: { numero: 1 | 2 | 3; titulo: string; pasos: PasoProceso[] }) {
  const actual = pasos.findIndex((p) => !p.hecho);
  return (
    <section className="caja f2-proc" aria-label={`Proceso ${numero} de 3: ${titulo}`}>
      <div><h2 className="h-caja">{titulo}</h2><span className="se-suave">Proceso {numero} de 3</span></div>
      <ol>{pasos.map((p, i) => (
        <li key={p.nombre} className={p.hecho ? "hecho" : i === actual ? "is-on" : undefined} aria-current={i === actual ? "step" : undefined}>
          <span className="f2-n" aria-hidden="true">{p.hecho ? <Check /> : i + 1}</span>
          <span className="f2-paso">{p.nombre}{p.hecho ? <span className="solo-lector"> (hecho)</span> : null}<span className="se-suave">{p.detalle}</span></span>
        </li>
      ))}</ol>
    </section>
  );
}

export function NadieEnLaFase() {
  return (
    <section className="caja"><div className="estado"><ListChecks /><h2 className="h-caja">Todavía no hay nadie en la fase 2</h2>
      <p className="t-vacio">Aquí aparecen las personas cuando se confirma quién pasa la fase 1.</p><Link className="btn btn-borde" href="/admin/seleccion/fase-1">Ir a la fase 1</Link></div></section>
  );
}
