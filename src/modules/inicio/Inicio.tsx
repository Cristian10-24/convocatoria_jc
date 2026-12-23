// «Inicio» (diseño aprobado, dic. 2026): en qué fase va la convocatoria, qué falta por hacer y el avance por ciudad.
// Recibe todo listo de `armarInicio`; aquí no se decide nada.
import { ChevronRight, CircleAlert, CircleCheck, CircleDashed, Clock, Info, Mail, Users } from "lucide-react";
import Link from "next/link";
import Bandera from "@/shared/ui/Bandera";
import type { FasePais } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { mil, type FilaCiudad, type Tarea, type VistaInicio } from "./armar";
import "./inicio.css";

type Props = { nombre: string; vista: VistaInicio; administra: boolean; estados: Record<FasePais, { nombre: string; clase: string }> };

const ICONO_TAREA = { mal: <CircleAlert />, alerta: <Clock />, info: <Info /> } satisfies Record<Tarea["tono"], React.ReactNode>;

export default function Inicio({ nombre, vista: v, administra, estados }: Props) {
  return (
    <>
      <div className="t-cab">
        <div>
          <h1>Inicio</h1>
          <p>Hola, {nombre}. Así va la convocatoria.</p>
        </div>
      </div>
      <FaseActual vista={v} />
      <div className="n-dos">
        <div className="n-col">
          <PorHacer tareas={v.tareas} />
          {v.ciudades ? <Ciudades c={v.ciudades} /> : (
            <section className="caja estado n-ciudades" aria-labelledby="n-vacio">
              <Users />
              <h2 id="n-vacio" className="h-caja">Todavía no hay inscripciones</h2>
              <p className="t-vacio">Cuando se inscriba la primera persona, aquí verás el avance de cada ciudad.</p>
              {administra ? <Link className="btn btn-borde" href="/admin/paises">Ver Países y fechas</Link> : null}
            </section>
          )}
        </div>
        <div className="n-col">
          <Paises paises={v.paises} estados={estados} administra={administra} />
          <Correos c={v.correos} administra={administra} />
        </div>
      </div>
    </>
  );
}

function FaseActual({ vista: { actual: a, recorrido } }: { vista: VistaInicio }) {
  return (
    <section className="caja n-fase" aria-label="Fase actual">
      <div className="n-actual">
        <div className="n-actual-t">
          <p>Fase actual <span className={`chip c-${a.estado.color === "ok" ? "si" : a.estado.color}`}>{a.estado.texto}</span></p>
          <h2>{a.nombre}</h2>
        </div>
        <div><small>Desde</small><b>{a.desde}</b><small>{a.desdeNota}</small></div>
        <div><small>Hasta</small><b>{a.hasta}</b><small>{a.hastaNota}</small></div>
        <div className="n-actual-n"><small>{a.personasDe}</small><b className="n-cifra">{mil(a.personas)}</b><small>{a.personasNota}</small></div>
      </div>
      <ol className="n-linea" aria-label="Recorrido de la convocatoria">
        {recorrido.map((e) => (
          <li key={e.id} className={`es-${e.estado}`} aria-current={e.estado === "actual" ? "step" : undefined}>
            <b>
              {e.estado === "hecha" ? <><CircleCheck /><span className="solo-lector">Terminada: </span></> : e.estado === "luego" ? <CircleDashed /> : <Clock />}
              {e.nombre}
            </b>
            <small>{e.fechas}</small>
            {e.personas === null ? <span className="n-definir">Por definir</span> : <span className="n-personas">{mil(e.personas)}</span>}
            <small>{e.nota}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

function PorHacer({ tareas }: { tareas: Tarea[] }) {
  return (
    <section className="caja tb-caja" aria-labelledby="n-hacer">
      <div className="n-cab"><h2 id="n-hacer" className="h-caja">Por hacer</h2>{tareas.length ? <span className="chip c-no">{tareas.length}</span> : null}</div>
      {tareas.length ? (
        <ul className="n-tareas">
          {tareas.map((t, i) => (
            <li key={t.id}>
              <span className={`n-ico n-${t.tono}`} aria-hidden="true">{ICONO_TAREA[t.tono]}</span>
              <div><b>{t.titulo}</b><small>{t.detalle}</small></div>
              <Link className={i ? "btn btn-borde" : "btn btn-primario"} href={t.href} aria-label={`${t.boton}: ${t.titulo}`}>{t.boton}</Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="n-nada">
          <CircleCheck />
          <div><b>No tienes nada pendiente</b><small>Cuando haya algo por revisar o confirmar, aparecerá aquí.</small></div>
        </div>
      )}
    </section>
  );
}

function Ciudades({ c }: { c: NonNullable<VistaInicio["ciudades"]> }) {
  const celdas = (f: Pick<FilaCiudad, "cifras" | "parte">) => (
    <>
      {f.cifras.map((n, i) => <td key={c.columnas[i]} className="n-num"><span className="tb-et">{c.columnas[i]}: </span>{mil(n)}</td>)}
      <td className="n-parte">
        <span className="solo-lector">{c.parte}: </span>
        <span className="n-barra"><span className="b-pista" aria-hidden="true"><span style={{ width: `${f.parte}%` }} /></span><b>{f.parte} %</b></span>
      </td>
    </>
  );
  return (
    <section className="caja tb-caja n-ciudades" aria-labelledby="n-ciudades">
      <div className="n-cab"><div><h2 id="n-ciudades" className="h-caja">Avance por ciudad</h2><small>{c.explica}</small></div></div>
      <table className="tbl tb n-tabla">
        <thead>
          <tr><th scope="col">Ciudad</th>{c.columnas.map((x) => <th key={x} scope="col" className="n-num">{x}</th>)}<th scope="col" className="n-parte">{c.parte}</th></tr>
        </thead>
        <tbody>
          {c.filas.map((f) => (
            <tr key={f.id}>
              <td className="tb-pri">{f.href ? <Link className="enlace-fila" href={f.href}><b>{f.nombre}</b></Link> : <b>{f.nombre}</b>}<div className="sub-celda">{f.pais}</div></td>
              {celdas(f)}
            </tr>
          ))}
          <tr className="n-total"><td className="tb-pri"><b>{c.total.nombre}</b></td>{celdas(c.total)}</tr>
        </tbody>
      </table>
      {c.vacias.length ? <p className="n-pie">Sin inscripciones: {c.vacias.join(", ")}.</p> : null}
    </section>
  );
}

function Paises({ paises, estados, administra }: { paises: VistaInicio["paises"] } & Pick<Props, "estados" | "administra">) {
  return (
    <section className="caja tb-caja" aria-labelledby="n-paises">
      <div className="n-cab"><h2 id="n-paises" className="h-caja">Países</h2>{administra ? <Link className="btn btn-texto" href="/admin/paises">Países y fechas</Link> : null}</div>
      <ul className="n-lista">
        {paises.map((p) => (
          <li key={p.pais}>
            <Bandera pais={p.pais} />
            <div><b>{NOMBRE_PAIS[p.pais]} <span className={`chip mini ${estados[p.fase].clase}`}>{estados[p.fase].nombre}</span></b><small>{p.detalle}</small></div>
            <div className="n-derecha"><b>{mil(p.inscritos)}</b><small>{p.inscritos === 1 ? "inscrito" : "inscritos"}</small></div>
          </li>
        ))}
        {paises.length ? null : <li><small>No tienes países asignados. Pídeselos a Administración.</small></li>}
      </ul>
    </section>
  );
}

function Correos({ c, administra }: { c: VistaInicio["correos"]; administra: boolean }) {
  const fila = (f: (typeof c.filas)[number]) => <><span><b>{f.nombre}</b><small>{f.detalle}</small></span><b>{mil(f.cuantos)}</b></>;
  return (
    <section className="caja tb-caja" aria-labelledby="n-correos">
      <div className="n-cab"><h2 id="n-correos" className="h-caja">Correos con problemas</h2></div>
      {c.total ? (
        <>
          <p className="n-malos"><b>{mil(c.total)}</b> {c.total === 1 ? "correo no salió" : "correos no salieron"}</p>
          <ul className="n-correos">
            {c.filas.map((f) => <li key={f.nombre}>{administra ? <Link href={f.href}>{fila(f)}<ChevronRight /></Link> : <div>{fila(f)}</div>}</li>)}
          </ul>
          {administra ? null : <p className="n-pie">Administración corrige las direcciones.</p>}
        </>
      ) : <p className="n-sin"><Mail />Todos los correos enviados salieron bien.</p>}
      {c.pendientes ? <p className="n-pie">{c.pendientes === 1 ? "Hay 1 confirmación en espera. Se envía sola." : `Hay ${mil(c.pendientes)} confirmaciones en espera. Se envían solas.`}</p> : null}
    </section>
  );
}
