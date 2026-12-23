// Paso 2 de la fase 1: cuántas personas pasarían, dónde y por qué salen las demás.
import { ArrowRight, Calculator, Hand, Info } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import { cuantas, formatoNumero } from "../fase1/config";
import { aQueryFase1, type FiltrosFase1 } from "../fase1/filtros";
import type { LineaLugar, ResumenSimulacion } from "../fase1/service";
import { Simular } from "./AccionesFase1";

const n = (x: number) => formatoNumero.format(x);
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const cambio = (ahora: number, antes: number | null | undefined) => (antes == null ? "" : ahora === antes ? "Igual" : `${ahora > antes ? "+" : "−"}${n(Math.abs(ahora - antes))}`);
export const contra = (pasan: number, estimado: number) => (pasan === estimado ? "igual" : `${n(Math.abs(pasan - estimado))} ${pasan > estimado ? "más" : "menos"}`);

export function SinSimulacion({ puede, revision }: { puede: boolean; revision: number }) {
  return (
    <section className="caja"><div className="estado"><Calculator /><h2 className="h-caja">Todavía no hay una simulación</h2>
      <p className="t-vacio">Prueba los criterios para ver cuántas personas pasarían. Simular no cambia nada ni envía correos.</p>
      {puede ? <Simular revision={revision} bloqueado={false} principal /> : null}
      <Link className="btn btn-texto" href="/admin/seleccion/fase-1">Ver los criterios</Link></div></section>
  );
}

export default function SimulacionFase1({ r, ruta }: { r: ResumenSimulacion; ruta: string }) {
  const { todo } = r, salen = todo.total - todo.pasan, antes = todo.antes;
  const ver = (f: Partial<FiltrosFase1>) => `${ruta}${aQueryFase1({ paso: 3, ...f })}`;
  const frente = (a: number, b: number | null | undefined) => { const c = cambio(a, b); return !c ? null : <span className="sub-celda">{c === "Igual" ? "Igual que la anterior" : `${c} frente a la anterior`}</span>; };
  const celdas = (l: LineaLugar) => (
    <>
      <td className="num"><span className="tb-et">Inscritos: </span>{n(l.total)}</td>
      <td className="num"><span className="tb-et">Pasarían: </span><b>{n(l.pasan)}</b></td>
      <td className="num">{l.estimado ? <><span className="tb-et">Estimado: </span>{n(l.estimado)}<span className="sub-celda">{contra(l.pasan, l.estimado)}</span></> : <span className="se-suave">Sin estimado</span>}</td>
      <td className="num"><span className="tb-et">Saldrían: </span>{n(l.total - l.pasan)}</td>
      <td><span className="f1-barra"><span className="f1-riel" aria-hidden="true"><span style={{ width: `${pct(l.pasan, l.total)}%` }} /></span><span>{pct(l.pasan, l.total)} %<span className="tb-et"> pasaría</span></span></span></td>
      <td className="num">{l.antes ? <><span className="tb-et">Cambio en los que pasan: </span>{cambio(l.pasan, l.antes.pasan)}</> : <span className="se-suave">Primera</span>}</td>
    </>
  );
  return (
    <>
      <div className="aviso-info"><Info /><span><b>Esto es una simulación.</b> Nadie pasa ni sale todavía, y no se envía ningún correo.</span></div>
      <p className="se-suave f1-linea">Simulado el {cuando(r.en)}, por {r.por}. Versión {r.version} de los criterios. {r.anterior ? `Comparado con la simulación anterior: ${cuando(r.anterior.en)}, versión ${r.anterior.version}.` : "Es la primera simulación: todavía no hay con qué comparar."}</p>
      <section className="caja se-cifras" aria-label="Resumen de la simulación">
        <div className="se-cifra"><span>Inscritos evaluados</span><b>{n(todo.total)}</b>{frente(todo.total, antes?.total)}</div>
        <div className="se-cifra"><span>Pasarían</span><b className="se-bien">{n(todo.pasan)} <small>{pct(todo.pasan, todo.total)} %</small></b>{frente(todo.pasan, antes?.pasan)}{todo.estimado ? <span className="sub-celda">Estimado: {n(todo.estimado)} ({contra(todo.pasan, todo.estimado)})</span> : null}</div>
        <div className="se-cifra"><span>Saldrían</span><b className="se-mal">{n(salen)} <small>{todo.total ? 100 - pct(todo.pasan, todo.total) : 0} %</small></b>{frente(salen, antes ? antes.total - antes.pasan : null)}</div>
      </section>
      {r.repetidas || r.aMano ? (
        <div className="aviso-info"><Hand /><span>
          {r.aMano ? `Hay ${r.aMano === 1 ? "1 decisión cambiada" : `${n(r.aMano)} decisiones cambiadas`} a mano. Se ${r.aMano === 1 ? "conserva y no está" : "conservan y no están"} en estas cifras. ` : ""}
          {r.repetidas ? `${r.repetidas === 1 ? "Una inscripción marcada como «Repetida» no se evaluó" : `${n(r.repetidas)} inscripciones marcadas como «Repetidas» no se evaluaron`}.` : ""}
        </span></div>
      ) : null}

      <section className="caja tb-caja" aria-label="Por país y ciudad">
        <div className="tb-cab"><h2 className="h-caja">Por país y ciudad</h2></div>
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla por país y ciudad">
          <table className="tbl tb">
            <thead><tr><th scope="col">Lugar</th><th scope="col" className="num">Inscritos</th><th scope="col" className="num">Pasarían</th><th scope="col" className="num">Estimado</th><th scope="col" className="num">Saldrían</th><th scope="col">Porcentaje que pasa</th><th scope="col" className="num">Cambio</th><th scope="col"><span className="solo-lector">Ver personas</span></th></tr></thead>
            <tbody>
              {r.paises.map((p) => (
                <Fragment key={p.pais}>
                  <tr className="f1-pais"><td className="tb-pri"><span className="f1-lugar"><Bandera pais={p.pais} /><b>{NOMBRE_PAIS[p.pais]}</b></span></td>{celdas(p)}
                    <td className="tb-fin"><Link className="btn-ico" href={ver({ pais: p.pais })} aria-label={`Ver las personas de ${NOMBRE_PAIS[p.pais]}`} title="Ver personas"><ArrowRight /></Link></td></tr>
                  {p.ciudades.map((c) => (
                    <tr key={c.id}><td className="tb-pri f1-ciudad">{c.nombre}</td>{celdas(c)}
                      <td className="tb-fin">{c.total ? <Link className="btn-ico" href={ver({ pais: p.pais, ciudad: c.id })} aria-label={`Ver las personas de ${c.nombre}, ${NOMBRE_PAIS[p.pais]}`} title="Ver personas"><ArrowRight /></Link> : null}</td></tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {r.motivos.length ? (
        <section className="caja tb-caja" aria-label="Por qué saldrían">
          <div className="tb-cab"><h2 className="h-caja">Por qué saldrían</h2><span className="se-suave">Una persona puede tener más de un motivo.</span></div>
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de motivos">
            <table className="tbl tb">
              <thead><tr><th scope="col">Motivo</th><th scope="col">Criterio</th><th scope="col" className="num">Personas</th><th scope="col" className="num">Cambio</th><th scope="col"><span className="solo-lector">Ver personas</span></th></tr></thead>
              <tbody>{r.motivos.map((m) => (
                <tr key={m.id}><td className="tb-pri"><b>{m.nombre}</b></td><td>{m.condicion}</td><td className="num">{cuantas(m.cuantos)}</td><td className="num">{m.antes === null ? <span className="se-suave">Primera</span> : cambio(m.cuantos, m.antes)}</td>
                  <td className="tb-fin">{m.cuantos ? <Link className="btn-ico" href={ver({ motivo: m.id })} aria-label={`Ver a quienes salen por: ${m.nombre}`} title="Ver personas"><ArrowRight /></Link> : null}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
