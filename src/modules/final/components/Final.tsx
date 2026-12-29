// /admin/seleccion/final: la fórmula (general o de una ciudad), los cupos y el resultado. Al navegador solo llega lo que el rol puede ver.
import { ArrowLeft, ArrowRight, CalendarClock, ChevronRight, CircleAlert, CircleCheck, Eye, Info, Lock, Mail, Monitor, Search, TriangleAlert, UserCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import MenuExportar from "@/shared/ui/panel/MenuExportar";
import { cifra, criteriosDe, cuantas, errorCupos, METAS, NOMBRE_EMPATE, NOMBRE_META, quienes, RUTA, textoCriterios, textoPuntos, totalReservado, type Meta } from "../config";
import { aQuery, coincide, type Filtros } from "../filtros";
import { anios, conMovimiento, contexto, cubreTodo, generalDe, huellaDe, lista, misCiudades, razonDe, textoAvisos, textoMeta, type Alcance, type Ciudad, type Contexto, type Fuente, type Permisos } from "../service";
import { AgregarCiudad, CambiarCiudad, Confirmar, DecidirEmpate, DecidirMeta, EditarCupos, QuitarCupos, Reabrir, VerPersona, type CiudadCupos, type ParaConfirmar } from "./Decidir";
import { AccionesPunto, AgregarPuntos, CrearPropia, EditarPorcentajes, EditarReglas, Ejemplo, ElegirFormula, UsarGeneral } from "./Formula";
import { Listo } from "./Piezas";
import "./final.css";

const TAM = 25, API = "/api/admin/seleccion/final/exportar";
type Ver = Permisos & { exporta: boolean; correos: boolean };
type Props = { c: Contexto; alcance: Alcance; f: Filtros; permisos: Ver; mias: Ciudad[] };
const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const cuando = (d: Date): string => fecha.format(d).replace(/\.$/, "");
const corta = (iso: string): string => new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${iso}T12:00:00Z`)).replace(".", "");
const enlace = (f: Partial<Filtros>): string => `${RUTA}${aQuery(f)}`;

export default async function Final({ fuente, alcance, filtros: f, permisos }: { fuente: Fuente; alcance: Alcance; filtros: Filtros; permisos: Ver }) {
  const c = await contexto(fuente), mias = misCiudades(c, alcance), p: Props = { c, alcance, f, permisos, mias }, una = f.vista === "resultado" && !c.espera ? mias.find((x) => x.lugar.id === f.ciudad && conMovimiento(x)) : undefined;
  if (una) return <UnaCiudad {...p} x={una} />;
  const confirma = f.vista === "resultado" && !c.espera && permisos.gestiona ? <ConfirmarTodas {...p} /> : null;
  return (
    <>
      <div className="t-cab"><div><h1>Selección final</h1><p>Porcentajes, cupos por ciudad y grupo final.{c.fases.final?.fin ? ` Hasta el ${corta(c.fases.final.fin)}.` : ""}</p></div>
        <div className="fn-acciones">
          {f.vista === "resultado" && !c.espera && permisos.exporta ? <MenuExportar excel={`${API}?formato=xlsx`} csv={`${API}?formato=csv`} /> : null}
          {f.vista === "formula" ? <Link className="btn btn-primario" href={enlace({ vista: "cupos" })}><ArrowRight />Ir a cupos</Link> : f.vista === "cupos" ? <Link className="btn btn-primario" href={enlace({ vista: "resultado" })}><ArrowRight />Ver resultado</Link> : confirma}
        </div></div>
      <nav aria-label="Pasos de la selección final"><ol className="fn-pasos">{([["formula", "Fórmula"], ["cupos", "Cupos"], ["resultado", "Resultado"]] as const).map(([v, t], i) => (
        <li key={v} className={f.vista === v ? "is-on" : undefined}><span>{i + 1}</span><Link href={enlace({ vista: v })} aria-current={f.vista === v ? "step" : undefined}>{t}</Link></li>))}</ol></nav>
      <Listo />
      <Avisos gestiona={permisos.gestiona} />
      {f.vista === "formula" ? <Formula {...p} /> : f.vista === "cupos" ? <Cupos {...p} /> : c.espera ? <Espera c={c} /> : <Resultado {...p} />}
    </>
  );
}
function Avisos({ gestiona }: { gestiona: boolean }) {
  return gestiona ? <div className="fn-gris fn-solo-celular"><Monitor /><span>Desde el celular puedes consultar. Para editar o confirmar, abre el panel en un computador.</span></div>
    : <div className="fn-gris"><Eye /><span>Tu rol puede consultar la selección final, sin cambiarla.</span></div>;
}
function Espera({ c }: { c: Contexto }) {
  return <section className="caja"><div className="estado"><CalendarClock /><h2 className="h-caja">{c.espera === "entrevistas" ? `Las entrevistas terminan el ${corta(c.fases.entrevistas!.fin!)}` : "Primero termina las entrevistas"}</h2>
    <p className="t-vacio">El resultado usa las notas de los jurados y se abre cuando terminen las entrevistas. Mientras tanto puedes dejar listos la fórmula y los cupos.</p><Link className="btn btn-borde" href="/admin/seleccion/entrevistas">Ir a Entrevistas</Link></div></section>;
}
const Cab = ({ titulo, texto, children }: { titulo: string; texto?: string; children?: ReactNode }) => <div className="fn-cab"><div><h2 className="h-caja">{titulo}</h2>{texto ? <p className="fn-suave">{texto}</p> : null}</div>{children}</div>;
const NombreCiudad = ({ x, href, aviso, pais }: { x: Ciudad; href?: string; aviso?: string; pais?: boolean }) => <div className="fn-ciudad"><Bandera pais={x.lugar.pais} /><div>{href ? <Link href={href}>{x.lugar.nombre}</Link> : <b>{x.lugar.nombre}</b>}{pais ? <span className="sub-celda">{NOMBRE_PAIS[x.lugar.pais]}</span> : null}{aviso ? <span className="fn-avisa"><TriangleAlert />{aviso}</span> : null}</div></div>;
const Ir = ({ href, texto }: { href: string; texto: string }) => <Link className="btn-ico" href={href} aria-label={texto} title={texto}><ChevronRight /></Link>;

// ---------- 1. Fórmula ----------

const ORIGEN = { general: ["Usa la general", "chip c-no"], propia: ["Fórmula propia", "chip c-info"], bloqueada: ["Bloqueada", "chip c-si"] } as const;
function Formula({ c, alcance, f, permisos, mias }: Props) {
  const x = f.ciudad ? mias.find((y) => y.lugar.id === f.ciudad) : undefined, general = generalDe(c.estado), formula = x ? x.formula : general, nombre = x?.lugar.nombre ?? "", { revision } = c.estado;
  const usan = c.ciudades.filter((y) => y.origen === "general"), propias = c.ciudades.filter((y) => y.origen === "propia").length, bloqueadas = c.ciudades.filter((y) => y.origen === "bloqueada").length;
  const edita = permisos.gestiona && (x ? x.origen === "propia" : cubreTodo(alcance)), base = { revision, lugar: x?.lugar.id ?? null, nombre: nombre || "la fórmula general", formula, preguntas: c.preguntas, paises: x ? [x.lugar.pais] : [...alcance.paises] };
  const calculadas = x ? [x] : usan.filter((y) => alcance.paises.includes(y.lugar.pais)), bajo = calculadas.reduce((t, y) => t + y.bajo, 0), gente = calculadas.flatMap((y) => [...y.sel, ...y.esp]).flatMap((r) => c.gente.get(r.id) ?? []);
  const menos = [propias ? cuantas(propias, "que tiene una propia", "que tienen una propia") : "", bloqueadas ? cuantas(bloqueadas, "ya confirmada", "ya confirmadas") : ""].filter(Boolean).join(" y ");
  const texto = !x ? `Vale para todas las ciudades, menos ${menos || "las que tengan una propia"}.${permisos.gestiona && !cubreTodo(alcance) ? " La cambia quien tiene los cuatro países. Tú puedes crear una propia para tus ciudades." : ""}`
    : x.origen === "bloqueada" ? `Quedó guardada al confirmar la ciudad. Para cambiarla, hay que reabrir ${nombre}. Las demás ciudades se pueden seguir cambiando.` : x.origen === "propia" ? `Los cambios que se hagan en la general no llegan a ${nombre}.` : `${nombre} sigue la general. Crea una propia si necesita otros porcentajes o más criterios.`;
  const criterios = criteriosDe(formula), deGeneral = new Map(criteriosDe(general).map((k) => [k.id, k.peso])), reglas = formula.reglas;
  return <>
    <section className="caja fn-elegir" aria-label="Fórmula que ves"><ElegirFormula valor={x?.lugar.id ?? ""} opciones={mias.map((y) => ({ id: y.lugar.id, nombre: `${y.lugar.nombre}${y.origen === "bloqueada" ? " (bloqueada)" : y.origen === "propia" ? " (propia)" : ""}` }))} />
      <span className={x ? ORIGEN[x.origen][1] : "chip c-no"}>{x ? ORIGEN[x.origen][0] : `La ${usan.length === 1 ? "usa" : "usan"} ${cuantas(usan.length, "ciudad", "ciudades")}`}</span><span className="fn-crece" />
      {x && permisos.gestiona && x.origen === "general" ? <CrearPropia revision={revision} lugar={x.lugar.id} /> : null}{x && permisos.gestiona && x.origen === "propia" ? <UsarGeneral revision={revision} lugar={x.lugar.id} nombre={nombre} /> : null}{x?.confirmada ? <Link className="btn btn-borde" href={enlace({ vista: "resultado", ciudad: x.lugar.id })}>Ver la ciudad</Link> : null}
      <p className="fn-p">{texto}</p></section>
    <div className="fn-dos"><div className="fn-col">
      <section className="caja fn-caja" aria-label="Criterios y porcentajes"><Cab titulo="Criterios y porcentajes" texto="Cuánto vale cada criterio en el puntaje final.">{edita ? <EditarPorcentajes {...base} /> : null}</Cab>
        <div className="fn-barra" aria-hidden="true">{criterios.map((k, i) => <span key={k.id} className={`fn-c${i % 7}`} style={{ width: `${k.peso}%` }} />)}</div>
        {criterios.map((k, i) => { const antes = deGeneral.get(k.id), nota = x && x.origen === "propia" ? (antes === undefined ? `Solo en ${nombre}` : antes !== k.peso ? `En la general: ${antes} %` : "") : ""; return <div key={k.id} className="fn-fila"><span className={`fn-punto fn-c${i % 7}`} aria-hidden="true" /><div className="fn-crece"><b>{k.nombre}</b><span className="fn-suave">{k.detalle}</span>{nota ? <span className="fn-info">{nota}</span> : null}</div><b className="fn-grande">{k.peso} %</b></div>; })}
      </section>
      {!x ? <section className="caja fn-caja" aria-label="Fórmula de cada ciudad"><Cab titulo="Fórmula de cada ciudad" texto="Abre una ciudad para darle otros porcentajes o más criterios." />
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de fórmulas por ciudad"><table className="tbl tb"><thead><tr><th scope="col">Ciudad</th><th scope="col">Criterios y porcentajes</th><th scope="col">Fórmula</th><th scope="col"><span className="solo-lector">Ver fórmula</span></th></tr></thead>
          <tbody>{mias.map((y) => <tr key={y.lugar.id}><td className="tb-pri"><NombreCiudad x={y} href={enlace({ ciudad: y.lugar.id })} /></td><td>{y.origen === "general" ? "Los mismos de la general" : textoCriterios(y.formula)}</td><td><span className={ORIGEN[y.origen][1]}>{ORIGEN[y.origen][0]}</span></td><td className="tb-fin"><Ir href={enlace({ ciudad: y.lugar.id })} texto={`Ver la fórmula de ${y.lugar.nombre}`} /></td></tr>)}</tbody></table></div></section> : null}
      <section className="caja fn-caja" aria-label="Puntos adicionales"><Cab titulo="Puntos adicionales" texto="Se suman solo aquí, después de la entrevista. No cuentan para pasar a la fase 2.">{edita ? <AgregarPuntos {...base} /> : null}</Cab>
        {formula.puntos.length ? <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de puntos adicionales"><table className="tbl tb"><thead><tr><th scope="col">Grupo</th><th scope="col" className="num">Puntos</th><th scope="col">Estado</th>{edita ? <th scope="col"><span className="solo-lector">Acciones</span></th> : null}</tr></thead>
          <tbody>{formula.puntos.map((k) => <tr key={k.id}><td className="tb-pri"><b>{k.nombre}</b><span className="sub-celda">{quienes(k, c.preguntas)}</span></td><td className="num"><span className="tb-et">Puntos: </span>{k.puntos ? <b>+{cifra(k.puntos)}</b> : <span className="fn-suave">Por definir</span>}</td><td><span className={k.activo ? "chip c-si" : "chip c-no"}>{k.activo ? "Activo" : "Apagado"}</span></td>
            {edita ? <td className="tb-fin"><AccionesPunto {...base} punto={k} reciben={c.espera ? null : gente.filter((g) => [g.valores[k.pregunta]].flat().some((r) => r && k.respuestas.includes(r))).length} /></td> : null}</tr>)}</tbody></table></div> : <p className="fn-vacio">Nadie recibe puntos adicionales con esta fórmula.</p>}</section>
      <section className="caja fn-caja" aria-label="Reglas"><Cab titulo="Reglas">{edita ? <EditarReglas {...base} /> : null}</Cab>
        <dl className="fn-reglas"><div><dt>Nota mínima de entrevista</dt><dd>{reglas.minimo ? `${cifra(reglas.minimo)} de 5` : "Sin mínimo"}</dd>{reglas.minimo && !c.espera ? <dd className="fn-suave">{cuantas(bajo, "persona no llega", "personas no llegan")}</dd> : null}</div>
          <div><dt>Máximo de puntos adicionales</dt><dd>{cuantas(reglas.maximo, "punto", "puntos")}</dd><dd className="fn-suave">Por persona, si suma por varios grupos</dd></div><div><dt>Si dos personas empatan</dt><dd>{NOMBRE_EMPATE[reglas.empate]}</dd><dd className="fn-suave">Si siguen iguales, decide una persona</dd></div></dl></section>
    </div><Ejemplo key={x?.lugar.id ?? ""} formula={formula} nombre={nombre} /></div>
  </>;
}

// ---------- 2. Cupos ----------

const conCupos = (c: Contexto, x: Ciudad): CiudadCupos => {
  const l = [...x.sel, ...x.esp];
  return { id: x.lugar.id, nombre: x.lugar.nombre, cupos: x.cupos, personas: c.espera ? null : l.length, hay: c.espera ? null : (Object.fromEntries(METAS.map((m) => [m, l.filter((r) => r[m]).length])) as Record<Meta, number>) };
};
function Cupos({ c, permisos, mias }: Props) {
  const van = mias.filter((x) => x.cupos), sin = mias.filter((x) => !x.cupos && !x.confirmada), solas = sin.filter((x) => x.sel.length + x.esp.length + x.falta.length), { revision } = c.estado, suma = (k: Meta | "q") => cifra(van.reduce((t, x) => t + x.cupos![k], 0)), personas = van.reduce((t, x) => t + x.sel.length + x.esp.length, 0);
  const orden = [...solas, ...sin.filter((x) => !solas.includes(x))].map((x) => conCupos(c, x));
  return <>
    {solas.length ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>{cuantas(solas.length, "ciudad tiene personas y no tiene cupos", "ciudades tienen personas y no tienen cupos")}</b><div>{solas.map((x) => x.lugar.nombre).join(", ")}. Sin cupos nadie de ahí puede quedar.</div></div></div> : null}
    <section className="caja fn-caja" aria-label="Cupos por ciudad"><Cab titulo="Cupos por ciudad" texto="Los mínimos se cumplen primero. Los demás cupos van por puntaje.">{permisos.gestiona ? <AgregarCiudad revision={revision} ciudades={orden} /> : null}</Cab>
      {!van.length ? <div className="estado"><h3 className="h-caja">Todavía no hay cupos</h3><p className="t-vacio">Agrega cada ciudad con sus cupos y los mínimos que debe cumplir el grupo.</p></div> : <>
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de cupos por ciudad"><table className="tbl tb fn-cupos"><thead><tr><th scope="col">Ciudad</th>{["Personas", "Cupos", "Mín. mujeres", "Mín. no binarias", "Mín. colegio", "Mín. bachilleres"].map((t) => <th key={t} scope="col" className="num">{t}</th>)}<th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
          <tbody>{van.map((x) => { const q = x.cupos!, n = x.sel.length + x.esp.length, aviso = errorCupos(q) || (!c.espera && n < q.q ? "Hay menos personas que cupos" : ""), z = conCupos(c, x); return (
            <tr key={x.lugar.id}><td className="tb-pri"><NombreCiudad x={x} pais aviso={aviso} /></td><td className="num"><span className="tb-et">Personas: </span>{c.espera ? "–" : cifra(n)}</td><td className="num"><span className="tb-et">Cupos: </span><b>{cifra(q.q)}</b></td>
              {METAS.map((m) => <td key={m} className="num"><span className="tb-et">{NOMBRE_META[m].nombre}: </span>{q[m] ? cifra(q[m]) : "–"}</td>)}
              <td className="tb-fin">{x.confirmada ? <span className="fn-candado" title="Ciudad confirmada"><Lock /><span className="solo-lector">Ciudad confirmada</span></span> : permisos.gestiona ? <div className="fn-acc fn-solo-ancho"><EditarCupos revision={revision} ciudad={z} /><QuitarCupos revision={revision} ciudad={z} /></div> : null}</td></tr>); })}</tbody></table></div>
        <div className="fn-totales"><b>{cuantas(van.length, "ciudad", "ciudades")}</b>{c.espera ? null : <span>{cuantas(personas, "persona", "personas")}</span>}<b>{suma("q")} cupos</b><span>{suma("muj")} para mujeres</span><span>{suma("nb")} para personas no binarias</span><span>{suma("col")} de colegio</span><span>{suma("bac")} de bachilleres</span></div></>}
    </section>
  </>;
}

// ---------- 3. Resultado ----------

const estadoDe = (x: Ciudad): readonly [string, string] => (x.confirmada ? ["Confirmada", "chip c-si"] : x.falta.length ? ["Faltan notas", "chip c-mal"] : x.avisos.length ? ["Por decidir", "chip c-alerta"] : x.sel.length ? ["Lista para confirmar", "chip c-info"] : ["Sin personas", "chip c-no"]);
function paraConfirmar(c: Contexto, van: Ciudad[], fuera: Ciudad[]): ParaConfirmar {
  const formulas = new Map<string, { nombres: string[]; criterios: string; puntos: string }>();
  for (const x of van) { const criterios = textoCriterios(x.formula), puntos = `Puntos adicionales: ${textoPuntos(x.formula).toLowerCase()}`, k = `${criterios}|${puntos}`, y = formulas.get(k); if (y) y.nombres.push(x.lugar.nombre); else formulas.set(k, { nombres: [x.lugar.nombre], criterios, puntos }); }
  return {
    lugares: van.map((x) => x.lugar.id), huella: huellaDe(van), total: van.reduce((t, x) => t + x.sel.length, 0), manos: van.reduce((t, x) => t + [...x.sel, ...x.esp].filter((r) => c.estado.manos[r.id]).length, 0),
    ciudades: van.map((x) => ({ nombre: x.lugar.nombre, pais: x.lugar.pais, cupos: x.sel.length, detalle: `${cifra(x.esp.length)} en lista de espera${x.cupos!.q > x.sel.length ? `, ${cuantas(x.cupos!.q - x.sel.length, "cupo libre", "cupos libres")}` : ""}` })),
    fuera: fuera.map((x) => ({ nombre: x.lugar.nombre, detalle: textoAvisos(x).join(". ") || "Sin personas" })), formulas: [...formulas.values()].map((x) => ({ nombre: x.nombres.length === 1 ? x.nombres[0]! : `${x.nombres.length} ciudades`, criterios: x.criterios, puntos: x.puntos })),
  };
}
function ConfirmarTodas({ c, mias }: Props) {
  const pendientes = mias.filter((x) => conMovimiento(x) && !x.confirmada), van = pendientes.filter(lista), todas = van.length > 1 && van.length === mias.filter(conMovimiento).length;
  return pendientes.length ? <Confirmar revision={c.estado.revision} datos={paraConfirmar(c, van, pendientes.filter((x) => !lista(x)))} boton={todas ? "Confirmar todas" : !van.length ? "Confirmar ciudades" : `Confirmar ${cuantas(van.length, "ciudad", "ciudades")}`} titulo={todas ? "Confirmar todas las ciudades" : `Confirmar ${cuantas(van.length, "ciudad", "ciudades")}`} /> : null;
}
function Resultado({ c, alcance, permisos, mias }: Props) {
  const van = mias.filter(conMovimiento), suma = (de: (x: Ciudad) => number) => van.reduce((t, x) => t + de(x), 0), sel = suma((x) => x.sel.length), cupos = suma((x) => x.cupos?.q ?? 0), bajo = suma((x) => x.bajo), sin = mias.reduce((t, x) => t + x.sinEntrevista, 0), confirmadas = van.filter((x) => x.confirmada).length;
  if (!van.length) return <section className="caja"><div className="estado"><CalendarClock /><h2 className="h-caja">Todavía no hay personas con entrevista</h2><p className="t-vacio">Cuando los jurados pongan sus notas, aquí verás quién queda en cada ciudad.</p><Link className="btn btn-borde" href="/admin/seleccion/entrevistas">Ir a Entrevistas</Link></div></section>;
  const cifras: [string, string, string][] = [
    ["Entrevistas calificadas", cifra(suma((x) => x.sel.length + x.esp.length + x.bajo)), sin ? `${cuantas(sin, "persona quedó sin entrevista", "personas quedaron sin entrevista")} y no ${sin === 1 ? "participa" : "participan"}` : ""], ["Con cupo", `${cifra(sel)} de ${cifra(cupos)}`, !cupos ? "Faltan los cupos" : cupos > sel ? cuantas(cupos - sel, "cupo libre", "cupos libres") : "Todos los cupos llenos"],
    ["En lista de espera", cifra(suma((x) => x.esp.length)), bajo ? `${cuantas(bajo, "persona no llegó", "personas no llegaron")} a la nota mínima` : ""], ["Ciudades confirmadas", `${confirmadas} de ${van.length}`, ""]];
  return <>
    {confirmadas === van.length ? <div className="aviso-panel ok"><Lock /><div className="fn-crece"><b>{cubreTodo(alcance) ? "La selección final está confirmada" : "Tus ciudades están confirmadas"}</b><div>Los correos se envían aparte.</div></div>{permisos.correos ? <Link className="btn btn-borde" href="/admin/correos/preparar"><Mail />Preparar correos</Link> : null}</div> : null}
    <section className="caja fn-caja" aria-label="Resumen"><dl className="fn-cifras">{cifras.map(([n, v, d]) => <div key={n}><dt>{n}</dt><dd className="fn-cifra">{v}</dd>{d ? <dd className="fn-suave">{d}</dd> : null}</div>)}</dl></section>
    <section className="caja fn-caja" aria-label="Resultado por ciudad"><Cab titulo="Resultado por ciudad" texto="Abre una ciudad para ver a cada persona." />
      <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de resultado por ciudad"><table className="tbl tb"><thead><tr><th scope="col">Ciudad</th><th scope="col">Con cupo</th><th scope="col" className="num">Lista de espera</th><th scope="col" className="num">Último puntaje</th><th scope="col">Mínimos</th><th scope="col">Estado</th><th scope="col"><span className="solo-lector">Ver ciudad</span></th></tr></thead>
        <tbody>{van.map((x) => { const e = estadoDe(x), a = x.confirmada ? [] : textoAvisos(x), href = enlace({ vista: "resultado", ciudad: x.lugar.id }), ultimo = x.sel.findLast((r) => r.por === "pun"), cumple = x.metas.filter((m) => !m.faltan).length, oculto = totalReservado(x.formula, c.preguntas) && !alcance.verSensibles; return (
          <tr key={x.lugar.id}><td className="tb-pri"><NombreCiudad x={x} href={href} /></td>
            <td><div className="fn-lleno"><span aria-hidden="true"><span style={{ width: `${x.cupos ? Math.min(100, Math.round((x.sel.length / x.cupos.q) * 100)) : 0}%` }} /></span><span>{x.cupos ? `${cifra(x.sel.length)} de ${cifra(x.cupos.q)}` : "Sin cupos"}{x.cupos ? <span className="tb-et"> con cupo</span> : null}</span></div></td>
            <td className="num">{cifra(x.esp.length)}<span className="tb-et"> en espera</span></td><td className="num"><span className="tb-et">Último puntaje: </span>{ultimo && !oculto ? cifra(ultimo.total) : "–"}</td>
            <td>{x.metas.length ? <span className="fn-meta fn-junto">{cumple === x.metas.length ? <CircleCheck className="fn-ok" /> : <CircleAlert className="fn-mal" />}{cumple} de {x.metas.length}<span className="tb-et"> mínimos</span></span> : "–"}</td>
            <td><span className={e[1]}>{e[0]}</span>{a.length ? <span className="sub-celda">{a.join(". ")}</span> : null}</td><td className="tb-fin"><Ir href={href} texto={`Ver ${x.lugar.nombre}`} /></td></tr>); })}</tbody></table></div></section>
  </>;
}

// ---------- Una ciudad ----------

function UnaCiudad({ c, alcance, f, permisos, mias, x }: Props & { x: Ciudad }) {
  const { revision } = c.estado, { id, nombre } = x.lugar, van = mias.filter(conMovimiento), e = estadoDe(x), puede = permisos.gestiona && !x.confirmada, ver = alcance.verSensibles, reservado = totalReservado(x.formula, c.preguntas), sinTotal = reservado && !ver, { hoy } = c;
  const grupo = f.lista === "sel" ? x.sel : x.esp, filas = grupo.map((r, i) => ({ r, n: i + 1, p: c.gente.get(r.id), mano: c.estado.manos[r.id] })).filter(({ r, p, mano }) => (!f.estudios || r[f.estudios]) && (!f.edad || (p && anios(p.fechaNacimiento, hoy) < 18 === (f.edad === "men"))) && (!f.razon || f.lista !== "sel" || r.por === f.razon) && (!f.mano || mano) && coincide(f.q, p?.nombre ?? "", p?.radicado ?? ""));
  const paginas = Math.max(1, Math.ceil(filas.length / TAM)), pagina = Math.min(f.pagina, paginas), hoja = filas.slice((pagina - 1) * TAM, pagina * TAM), pag = (n: number) => enlace({ ...f, pagina: n }), decision = x.confirmada || x.decidida ? c.estado.metas[id] : undefined, mal = x.metas.filter((m) => m.faltan), textoMal = mal.map(textoMeta).join(". ");
  const nombres = (l: string[]) => l.slice(0, 4).map((i) => c.gente.get(i)?.nombre ?? "").filter(Boolean).join(", ") + (l.length > 4 ? ` y ${l.length - 4} más` : "");
  return <>
    <div className="t-cab"><div className="fn-tit"><Link className="btn-ico" href={enlace({ vista: "resultado" })} aria-label="Volver a todas las ciudades" title="Volver a todas las ciudades"><ArrowLeft /></Link>
      <div><div className="fn-fila-t"><Bandera pais={x.lugar.pais} /><h1>{nombre}</h1><span className={e[1]}>{e[0]}</span></div><p>{x.cupos ? `${cifra(x.sel.length)} de ${cuantas(x.cupos.q, "cupo lleno", "cupos llenos")}` : "Sin cupos"}. {cuantas(x.esp.length, "persona", "personas")} en lista de espera.</p></div></div>
      <div className="fn-acciones"><CambiarCiudad valor={id} opciones={van.map((y) => ({ id: y.lugar.id, nombre: y.lugar.nombre }))} />{permisos.exporta ? <MenuExportar excel={`${API}?formato=xlsx&ciudad=${encodeURIComponent(id)}`} csv={`${API}?formato=csv&ciudad=${encodeURIComponent(id)}`} /> : null}
        {puede ? <Confirmar revision={revision} datos={paraConfirmar(c, lista(x) ? [x] : [], [])} boton="Confirmar ciudad" titulo={`Confirmar ${nombre}`} /> : null}{x.confirmada && permisos.reabre ? <Reabrir revision={revision} lugar={id} nombre={nombre} /> : null}</div></div>
    <Listo /><Avisos gestiona={permisos.gestiona} />
    {x.confirmada ? <div className="aviso-panel ok"><Lock /><div className="fn-crece"><b>{nombre} quedó confirmada</b><div>La confirmó {x.confirmada.por} el {cuando(x.confirmada.en)}. Los correos se envían aparte.</div></div></div> : null}
    {!x.cupos ? <div className="d-alerta" role="note"><TriangleAlert /><div className="fn-crece"><b>{nombre} no tiene cupos</b><div>Escríbelos para saber quién queda.</div></div>{permisos.gestiona ? <Link className="btn btn-borde fn-solo-ancho" href={enlace({ vista: "cupos" })}>Ir a cupos</Link> : null}</div> : null}
    {x.falta.length ? <div className="aviso-err" role="note"><CircleAlert /><div className="fn-crece"><b>{x.falta.length === 1 ? "Falta la nota de entrevista de 1 persona" : `Faltan las notas de entrevista de ${cifra(x.falta.length)} personas`}</b><div>{nombres(x.falta)}. No se puede confirmar la ciudad hasta que estén completas y no haya ninguna por revisar.</div></div><Link className="btn btn-borde" href="/admin/seleccion/entrevistas">Ver en Entrevistas</Link></div> : null}
    {x.empate ? <div className="d-alerta" role="note"><TriangleAlert /><div className="fn-crece"><b>Empate en {x.empate.cupos === 1 ? "el último cupo" : "los últimos cupos"}</b><div>{nombres(x.empate.entre)} tienen el mismo puntaje y las mismas notas. {x.empate.cupos === 1 ? "Queda un solo cupo." : `Quedan ${x.empate.cupos} cupos.`}</div></div>
      {puede ? <DecidirEmpate revision={revision} lugar={id} nombre={nombre} cupos={x.empate.cupos} personas={x.empate.entre.flatMap((i) => { const r = [...x.sel, ...x.esp].find((y) => y.id === i), p = c.gente.get(i); return r && p ? [{ id: i, nombre: p.nombre, detalle: `${p.radicado} · ${anios(p.fechaNacimiento, hoy)} años · ${r.bac ? "Bachiller" : "Colegio"}`, notas: `Entrevista ${cifra(r.entrevista)} de 5 · Prueba ${cifra(r.partes.pru?.valor ?? 0)} · Nota ${cifra(r.partes.nota?.valor ?? 0)}`, total: sinTotal ? "" : cifra(r.total) }] : []; })} /> : null}</div> : null}
    {x.avisos.includes("meta") ? <div className="d-alerta" role="note"><TriangleAlert /><div className="fn-crece"><b>Un mínimo no se alcanza</b><div>{textoMal}. {mal.some((m) => m.hay) ? "Quedan personas de ese grupo en la lista, pero darles el cupo rompe otro mínimo o quita un cambio a mano." : `Ya no hay más personas de ese grupo en la lista de ${nombre}.`}</div></div>{puede ? <DecidirMeta revision={revision} lugar={id} texto={`${textoMal} en ${nombre}.`} faltan={Math.max(...mal.map((m) => m.faltan))} /> : null}</div> : null}
    {decision && mal.length ? <div className="aviso-info"><Info /><div><b>{decision.que === "libre" ? (x.libres === 1 ? "Queda 1 cupo libre" : `Quedan ${cifra(x.libres)} cupos libres`) : "Los cupos siguen por puntaje"} aunque un mínimo no se alcance</b><div>{decision.por}, {cuando(decision.en)}. Motivo: {decision.motivo}</div></div></div> : null}
    {x.sinEntrevista ? <div className="fn-gris"><Info /><span>{cuantas(x.sinEntrevista, "persona de esta ciudad quedó sin entrevista y no participa", "personas de esta ciudad quedaron sin entrevista y no participan")}.</span></div> : null}
    <section className="caja fn-metas" aria-labelledby="fn-met"><div className="fn-cab"><h2 id="fn-met" className="h-caja">Así queda el grupo</h2>{puede && x.cupos ? <EditarCupos revision={revision} ciudad={conCupos(c, x)} /> : null}</div>
      <p className="fn-usa">{x.confirmada ? "Se calculó con: " : x.propia ? "Fórmula propia: " : "Fórmula general: "}{textoCriterios(x.formula).toLowerCase()}. <Link href={enlace({ ciudad: id })}>Ver fórmula</Link></p>
      {x.metas.length ? <div className="fn-mets">{x.metas.map((m) => <div key={m.meta}><b>{NOMBRE_META[m.meta].nombre}</b><div className="fn-progreso" aria-hidden="true"><span><span className={m.faltan ? "mal" : ""} style={{ width: `${Math.min(100, (m.van / x.cupos!.q) * 100)}%` }} /></span><i style={{ left: `${Math.min(100, (m.minimo / x.cupos!.q) * 100)}%` }} /></div><div className="fn-entre"><span>{cifra(m.van)} de mínimo {cifra(m.minimo)}</span><b className={m.faltan ? "fn-mal" : "fn-ok"}>{m.faltan ? `${m.faltan === 1 ? "Falta" : "Faltan"} ${cifra(m.faltan)}` : "Cumple"}</b></div></div>)}</div> : <p className="fn-suave">Esta ciudad no pide mínimos.</p>}</section>
    <nav aria-label="Listas de la ciudad"><ul className="fn-tabs">{([["sel", "Con cupo", x.sel.length], ["esp", "Lista de espera", x.esp.length]] as const).map(([l, t, n]) => <li key={l}><Link href={enlace({ vista: "resultado", ciudad: id, lista: l })} aria-current={f.lista === l ? "page" : undefined} scroll={false}>{t}<span>{cifra(n)}</span></Link></li>)}</ul></nav>
    <FiltrosUrl accion={RUTA} fijos={{ vista: "resultado", ciudad: id, ...(f.lista === "esp" ? { lista: "esp" } : {}) }} cuenta={filas.length} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre o número de inscripción" }} valores={{ q: f.q, estudios: f.estudios, edad: f.edad, razon: f.razon, mano: f.mano }}
      grupos={[{ titulo: "Persona", campos: [{ nombre: "estudios", etiqueta: "Estudios", tipo: "lista", opciones: [{ id: "col", nombre: "Estudiante de colegio" }, { id: "bac", nombre: "Bachiller" }] }, { nombre: "edad", etiqueta: "Edad", tipo: "lista", opciones: [{ id: "men", nombre: "Menor de edad" }, { id: "may", nombre: "Mayor de edad" }] }] },
        { titulo: "Resultado", campos: [f.lista === "sel" ? { nombre: "razon", etiqueta: "Razón", tipo: "lista", opciones: [{ id: "pun", nombre: "Por puntaje" }, { id: "min", nombre: "Para cumplir un mínimo" }, { id: "mano", nombre: "Cambio a mano" }] } : { nombre: "mano", etiqueta: "Cambio a mano", tipo: "lista", opciones: [{ id: "si", nombre: "Solo cambiadas a mano" }] }] }]} />
    <section className="caja tb-caja" aria-label="Personas"><div className="tb-cab" role="status"><b>{cuantas(filas.length, "persona", "personas")}</b></div>
      {!grupo.length ? <div className="estado"><h2 className="h-caja">{f.lista === "sel" ? "Nadie tiene cupo todavía" : "Nadie está en lista de espera"}</h2></div> : !hoja.length ? <div className="estado"><Search /><h2 className="h-caja">Nada coincide con tu búsqueda</h2><p className="t-vacio">Prueba con menos filtros o con otra palabra.</p><Link className="btn btn-borde" href={enlace({ vista: "resultado", ciudad: id, lista: f.lista })}>Limpiar todo</Link></div> : (
        <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de personas de la ciudad"><table className="tbl tb fn-personas"><thead><tr><th scope="col"><span aria-label="Puesto">N.º</span></th><th scope="col">Persona</th><th scope="col">Estudios</th>{sinTotal ? null : <th scope="col" className="num">Puntaje</th>}{ver ? <th scope="col" className="num">Adicionales</th> : null}<th scope="col">Razón</th><th scope="col"><span className="solo-lector">Ver detalle</span></th></tr></thead>
          <tbody>{hoja.map(({ r, n, p, mano }) => { const quien = p?.nombre ?? "Inscripción borrada"; return (
            <tr key={r.id}><td className="fn-n"><b>{cifra(n)}</b></td><td className="tb-pri"><VerPersona id={r.id} nombre={quien} puede={puede}>{quien}</VerPersona>{p ? <span className="sub-celda">{p.radicado} · {anios(p.fechaNacimiento, hoy)} años</span> : null}</td><td>{r.bac ? "Bachiller" : "Colegio"}</td>
              {sinTotal ? null : <td className="num"><b>{cifra(r.total)}</b><span className="tb-et"> puntos</span></td>}{ver ? <td className="num fn-solo-ancho">{r.extra ? `+${cifra(r.extra)}` : "–"}</td> : null}
              <td><span className="fn-meta">{mano ? <UserCheck /> : null}{razonDe(x, r, mano, ver, reservado)}</span></td><td className="tb-fin"><VerPersona id={r.id} nombre={quien} puede={puede} /></td></tr>); })}</tbody></table></div>)}
      {filas.length > TAM ? <nav className="tb-pie" aria-label="Páginas"><span>{cifra((pagina - 1) * TAM + 1)} a {cifra(Math.min(filas.length, pagina * TAM))} de {cifra(filas.length)}</span><span className="tb-paginas"><span>Página {pagina} de {paginas}</span>{pagina > 1 ? <Link className="btn btn-texto" href={pag(pagina - 1)}>Anterior</Link> : null}{pagina < paginas ? <Link className="btn btn-texto" href={pag(pagina + 1)}>Siguiente</Link> : null}</span></nav> : null}</section>
  </>;
}
