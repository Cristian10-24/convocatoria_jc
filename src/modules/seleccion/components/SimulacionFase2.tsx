// Pestaña «Simulación»: quiénes pasan a entrevista, cuántas personas serían y por qué no pasarían las demás.
import { ArrowRight, Calculator, FlaskConical, Hand } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import { cuantas, formatoNumero } from "../fase1/config";
import type { Fase2 } from "../fase2/estado";
import { aQueryFase2, type FiltrosFase2 } from "../fase2/filtros";
import { NOMBRE_MOTIVO, textoCiudades, textoRegla } from "../fase2/regla";
import { contarDecisiones2, resumirFase2, type Linea2 } from "../fase2/service";
import { SimularFase2 } from "./AccionesFase2";
import EditarRegla from "./EditarRegla";
import { Marco, RUTA_FASE2, type PropsVista } from "./MarcoFase2";
import { cambio, contra, pct } from "./SimulacionFase1";

const n = (x: number) => formatoNumero.format(x);
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));

export default async function SimulacionFase2(p: PropsVista & { fase: Fase2 }) {
  const { v, fase, alcance, puede } = p, r = resumirFase2(fase, v.lugares, await contarDecisiones2(fase, alcance));
  const estimado = v.lugares.reduce((t, l) => t + (v.estimado[l.id] ?? 0), 0);
  return (
    <Marco {...p} activa="simulacion" acciones={<>
      {puede ? <SimularFase2 revision={v.revision} sinRegla={!v.regla} otra={Boolean(r)} principal={!r || Boolean(v.viejo)} /> : null}
      {r && !v.viejo ? <Link className="btn btn-primario" href={`${RUTA_FASE2}?vista=resultado`}><ArrowRight />Ver resultado</Link> : null}
    </>}>
      <section className="caja se-caja" aria-label="Quiénes pasan">
        <div className="f1-corte"><div><h2 className="h-caja">Quiénes pasan a entrevista</h2>
          <p>{v.regla ? textoRegla(v.regla) : "Todavía no se ha definido. Escribe el puntaje mínimo de la prueba para poder simular."}</p>
          {v.regla ? <p className="ayuda">{textoCiudades(v.regla, v.lugares)} {estimado ? `Estimado: ${cuantas(estimado)} entre todas las ciudades.` : "Sin estimado por ciudad."} Versión {v.version}.</p> : null}</div>
          {puede ? <EditarRegla key={v.revision} revision={v.revision} regla={v.regla} estimado={v.estimado} lugares={v.lugares} /> : null}</div>
      </section>
      {!r ? (
        <section className="caja"><div className="estado"><Calculator /><h2 className="h-caja">Todavía no hay una simulación</h2><p className="t-vacio">Simula para ver cuántas personas pasarían a entrevista. No cambia nada ni envía correos.</p></div></section>
      ) : <Resumen r={r} />}
    </Marco>
  );
}

function Resumen({ r }: { r: NonNullable<ReturnType<typeof resumirFase2>> }) {
  const { todo } = r, a = todo.antes;
  const ver = (f: Partial<FiltrosFase2>) => `${RUTA_FASE2}${aQueryFase2({ vista: "resultado", ...f })}`;
  const frente = (x: number, y: number | undefined) => { const c = cambio(x, y); return c ? <span className="sub-celda">{c === "Igual" ? "Igual que la anterior" : `${c} frente a la anterior`}</span> : null; };
  const celdas = (l: Linea2) => (
    <>
      <td className="num"><span className="tb-et">En la fase: </span>{n(l.ahora.total)}</td>
      <td className="num"><span className="tb-et">Completaron: </span>{n(l.ahora.completos)}</td>
      <td className="num"><span className="tb-et">Pasarían: </span><b>{n(l.ahora.pasan)}</b></td>
      <td className="num">{l.estimado ? <><span className="tb-et">Estimado: </span>{n(l.estimado)}<span className="sub-celda">{contra(l.ahora.pasan, l.estimado)}</span></> : <span className="se-suave">Sin estimado</span>}</td>
      <td className={l.minimo === null ? "num tb-nada" : "num"}>{l.minimo === null ? null : <><span className="tb-et">Mínimo: </span>{l.minimo ? n(l.minimo) : "Sin mínimo"}</>}</td>
      <td><span className="f1-barra"><span className="f1-riel" aria-hidden="true"><span style={{ width: `${pct(l.ahora.pasan, l.ahora.completos)}%` }} /></span><span>{pct(l.ahora.pasan, l.ahora.completos)} %<span className="tb-et"> de quienes completaron</span></span></span></td>
      <td className="num">{l.antes ? <><span className="tb-et">Cambio en los que pasan: </span>{cambio(l.ahora.pasan, l.antes.pasan)}</> : <span className="se-suave">Primera</span>}</td>
    </>
  );
  return (
    <>
      <div className="aviso-info"><FlaskConical /><span><b>Esto es una simulación.</b> Nadie pasa ni sale todavía, y no se envía ningún correo.</span></div>
      <section className="caja se-cifras" aria-label="Resumen de la simulación">
        <div className="se-cifra"><span>Completaron las dos tareas</span><b>{n(todo.ahora.completos)} <small>{pct(todo.ahora.completos, todo.ahora.total)} % de {n(todo.ahora.total)}</small></b>{frente(todo.ahora.completos, a?.completos)}</div>
        <div className="se-cifra"><span>Pasarían a entrevista</span><b className="se-bien">{n(todo.ahora.pasan)} <small>{pct(todo.ahora.pasan, todo.ahora.total)} %</small></b>{frente(todo.ahora.pasan, a?.pasan)}{todo.estimado ? <span className="sub-celda">Estimado: {n(todo.estimado)} ({contra(todo.ahora.pasan, todo.estimado)})</span> : null}</div>
        <div className="se-cifra"><span>No pasarían</span><b className="se-mal">{n(todo.ahora.total - todo.ahora.pasan)} <small>{todo.ahora.total ? 100 - pct(todo.ahora.pasan, todo.ahora.total) : 0} %</small></b>{frente(todo.ahora.total - todo.ahora.pasan, a ? a.total - a.pasan : undefined)}</div>
      </section>
      <p className="se-suave f1-linea">Simulado el {cuando(r.en)}, por {r.por}. Versión {r.version} de la regla. {r.anterior === null ? "Es la primera simulación: todavía no hay con qué comparar." : `Comparado con la simulación anterior, versión ${r.anterior}.`}</p>
      {r.aMano ? <div className="aviso-info"><Hand /><span>Hay {r.aMano === 1 ? "1 decisión cambiada a mano. Se conserva y no está" : `${n(r.aMano)} decisiones cambiadas a mano. Se conservan y no están`} en estas cifras.</span></div> : null}
      <section className="caja tb-caja" aria-label="Por país y ciudad">
        <div className="tb-cab"><h2 className="h-caja">Por país y ciudad</h2></div>
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla por país y ciudad"><table className="tbl tb">
          <thead><tr><th scope="col">Lugar</th><th scope="col" className="num">En la fase</th><th scope="col" className="num">Completaron</th><th scope="col" className="num">Pasarían</th><th scope="col" className="num">Estimado</th><th scope="col" className="num">Puntaje mínimo</th><th scope="col">De quienes completaron</th><th scope="col" className="num">Cambio</th><th scope="col"><span className="solo-lector">Ver personas</span></th></tr></thead>
          <tbody>{r.paises.map((p) => (
            <Fragment key={p.pais}>
              <tr className="f1-pais"><td className="tb-pri"><span className="f1-lugar"><Bandera pais={p.pais} /><b>{NOMBRE_PAIS[p.pais]}</b></span></td>{celdas(p)}
                <td className="tb-fin"><Link className="btn-ico" href={ver({ pais: p.pais })} aria-label={`Ver las personas de ${NOMBRE_PAIS[p.pais]}`} title="Ver personas"><ArrowRight /></Link></td></tr>
              {p.ciudades.map((c) => (
                <tr key={c.id}><td className="tb-pri f1-ciudad">{c.nombre}</td>{celdas(c)}
                  <td className="tb-fin">{c.ahora.total ? <Link className="btn-ico" href={ver({ pais: p.pais, ciudad: c.id })} aria-label={`Ver las personas de ${c.nombre}, ${NOMBRE_PAIS[p.pais]}`} title="Ver personas"><ArrowRight /></Link> : null}</td></tr>
              ))}
            </Fragment>
          ))}</tbody></table></div>
      </section>
      <section className="caja tb-caja" aria-label="Por qué no pasarían">
        <div className="tb-cab"><h2 className="h-caja">Por qué no pasarían</h2><span className="se-suave">Una persona puede tener más de un motivo.</span></div>
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de motivos"><table className="tbl tb">
          <thead><tr><th scope="col">Motivo</th><th scope="col">Qué significa</th><th scope="col" className="num">Personas</th><th scope="col" className="num">Cambio</th><th scope="col"><span className="solo-lector">Ver personas</span></th></tr></thead>
          <tbody>{r.motivos.map((m) => (
            <tr key={m.id}><td className="tb-pri"><b>{NOMBRE_MOTIVO[m.id].nombre}</b></td><td>{NOMBRE_MOTIVO[m.id].que}</td><td className="num">{cuantas(m.cuantos)}</td><td className="num">{m.antes === null ? <span className="se-suave">Primera</span> : cambio(m.cuantos, m.antes)}</td>
              <td className="tb-fin">{m.cuantos ? <Link className="btn-ico" href={ver({ motivo: m.id })} aria-label={`Ver a quienes no pasarían por: ${NOMBRE_MOTIVO[m.id].nombre}`} title="Ver personas"><ArrowRight /></Link> : null}</td></tr>
          ))}</tbody></table></div>
      </section>
    </>
  );
}
