// /admin/seleccion/entrevistas: jornadas por día, personas sin turno, jurados, configuración y propuesta de jornadas.
import { CalendarClock, CalendarSync, CircleCheck, Info, Plus, Search, Sun, Sunset, TriangleAlert, UserPlus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { aLocal } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import FiltrosUrl from "@/shared/ui/panel/FiltrosUrl";
import { descansoDe, finDe, huecosDe, type Propuesta as Repartida } from "../agenda";
import { cifra, cuantas, cuando, diaBreve, diaLargo, diaMes, diasDeFase, enumerar, ESTADO_JORNADA, horaLegible, MOTIVOS, nombreDe, nombreDia, NOMBRE_MOTIVO, NOMBRE_PUBLICO, NOMBRE_PUESTO, nombrePanel, PUESTOS, type Jornada, type Turno } from "../config";
import { aQuery, coincide, type Filtros } from "../filtros";
import { ciudadDe, contexto, destinosDe, estadoJornada, huellaDe, misJornadas, paraCrear, porRevisar, proponerPara, sinTurno, type Alcance, type Contexto, type Fuente } from "../service";
import { ConfirmarPropuesta, CrearJornada, EditarConfig, EditarJurado, LlenarTurnos, type DatosJornadas } from "./Formularios";
import { Marco, RUTA, type Permisos } from "./Marco";
import { AccionesPersona } from "./Persona";

const TAM = 25;
type Props = { c: Contexto; alcance: Alcance; f: Filtros; permisos: Permisos };

export default async function Entrevistas({ fuente, alcance, filtros: f, permisos }: { fuente: Fuente; alcance: Alcance; filtros: Filtros; permisos: Permisos }) {
  const c = await contexto(fuente), p = { c, alcance, f, permisos };
  if (!c.personas && f.vista !== "config" && f.vista !== "jurados") return (
    <Marco activa="jornadas"><Vacio icono={<CalendarClock />} titulo="Primero confirma la fase 2" texto="Las entrevistas se organizan con las personas que la pasen. Mientras tanto puedes dejar lista la configuración."><Link className="btn btn-borde" href="/admin/seleccion/fase-2?vista=resultado">Ir a Fase 2</Link></Vacio></Marco>
  );
  return f.vista === "config" ? <Configuracion {...p} /> : f.vista === "sin" ? <SinTurno {...p} /> : f.vista === "jurados" ? <Jurados {...p} /> : f.vista === "propuesta" && permisos.organiza ? <Propuesta {...p} /> : <Jornadas {...p} />;
}

export function Vacio({ icono, titulo, texto, children }: { icono: ReactNode; titulo: string; texto: string; children?: ReactNode }) {
  return <section className="caja"><div className="estado">{icono}<h2 className="h-caja">{titulo}</h2><p className="t-vacio">{texto}</p>{children}</div></section>;
}
export const NadieCoincide = ({ limpiar }: { limpiar: string }) => <div className="estado"><Search /><h2 className="h-caja">Nada coincide con tu búsqueda</h2><p className="t-vacio">Prueba con menos filtros o con otra palabra.</p><Link className="btn btn-borde" href={limpiar}>Limpiar todo</Link></div>;
const pendientes = (c: Contexto, alcance: Alcance) => (misJornadas(c, alcance).length ? sinTurno(c, alcance).length : 0);
const grupoLugar = (c: Contexto, alcance: Alcance) => ({ titulo: "Lugar", campos: [
  { nombre: "pais", etiqueta: "País", tipo: "lista" as const, opciones: alcance.paises.length > 1 ? alcance.paises.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) : [] },
  { nombre: "ciudad", etiqueta: "Ciudad", tipo: "lista" as const, depende: "pais", opciones: c.lugares.filter((l) => alcance.paises.includes(l.pais)).map((l) => ({ id: l.id, nombre: l.nombre, grupo: l.pais })) },
] });
const hoyDe = (c: Contexto) => aLocal(c.w.ahora, "col").slice(0, 10);

// ---------- Jornadas ----------

function Jornadas(p: Props) {
  const { c, alcance, f, permisos } = p, mias = misJornadas(c, alcance), datos = paraCrear(c, alcance), faltan = pendientes(c, alcance);
  if (!mias.length) {
    const gente = [...c.personas!.values()].filter((x) => !x.repetida && alcance.paises.includes(x.pais)), egresados = gente.filter((x) => x.egresado).length;
    return <Marco activa="jornadas" acciones={permisos.organiza ? <><CrearJornada datos={datos} clase="btn btn-borde" />{gente.length ? <Link className="btn btn-primario" href={`${RUTA}?vista=propuesta`} prefetch={false}><CalendarSync />Proponer jornadas</Link> : null}</> : null}>
      <Vacio icono={<CalendarClock />} titulo="Todavía no hay jornadas" texto={`${cuantas(gente.length, "persona pasó", "personas pasaron")} la fase 2: ${cuantas(egresados, "egresada", "egresadas")} y ${cifra(gente.length - egresados)} de colegio. ${permisos.organiza ? "Te proponemos las jornadas por ciudad y tú las ajustas." : "El equipo que organiza las crea aquí."}`} /></Marco>;
  }
  const filtra = Boolean(f.q || f.pais || f.ciudad || f.horario || f.estado || f.equipo), ciudad = ciudadDe(c);
  const lista = mias.filter((j) => (!f.pais || j.pais === f.pais) && (!f.ciudad || j.ciudades.includes(f.ciudad)) && (!f.horario || j.horario === f.horario) && (!f.estado || estadoJornada(c, j) === f.estado) && (!f.equipo || (huecosDe(j) > 0) === (f.equipo === "no"))
    && (coincide(f.q, j.codigo, ...j.ciudades.map(ciudad)) || j.paneles.some((x) => x.turnos.flat().some((id) => { const y = c.personas!.get(id); return y && coincide(f.q, nombreDe(y), y.radicado); }))));
  const revisar = mias.map((j) => ({ j, n: porRevisar(c, j.n).length })).filter((x) => x.n);
  return (
    <Marco activa="jornadas" pendientes={faltan} acciones={permisos.organiza ? <CrearJornada datos={datos} /> : null}>
      {revisar.length ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>Hay notas por revisar</b><p className="en-p">{revisar.map(({ j, n }, i) => <span key={j.n}>{i ? ", " : ""}<Link href={`${RUTA}/${j.n}?ver=general`}>{j.codigo}</Link>: {cifra(n)}</span>)}. Llegaron cuando la casilla ya tenía otra nota o después de cerrar.</p></div></div> : null}
      <FiltrosUrl accion={RUTA} fijos={{}} cuenta={lista.length} unidad={["jornada", "jornadas"]} busca={{ nombre: "q", placeholder: "Persona, ciudad o jornada" }} valores={{ q: f.q, pais: f.pais, ciudad: f.ciudad, horario: f.horario, estado: f.estado, equipo: f.equipo }}
        grupos={[grupoLugar(c, alcance), { titulo: "Jornada", campos: [
          { nombre: "horario", etiqueta: "Horario", tipo: "lista", opciones: [{ id: "m", nombre: "Mañana" }, { id: "t", nombre: "Tarde" }] }, { nombre: "estado", etiqueta: "Estado", tipo: "lista", opciones: Object.entries(ESTADO_JORNADA).map(([id, e]) => ({ id, nombre: e.nombre })) },
          { nombre: "equipo", etiqueta: "Equipo", tipo: "lista", opciones: [{ id: "no", nombre: "Con puestos sin asignar" }, { id: "si", nombre: "Completo" }] },
        ] }]} />
      <Dias c={c} alcance={alcance} todas={c.agenda.jornadas!} lista={lista} filtra={filtra} crear={permisos.organiza && !filtra ? datos : null} />
    </Marco>
  );
}

/** Un día por fila, con su mañana y su tarde. En la propuesta las jornadas no se abren. */
function Dias({ c, alcance, todas, lista, filtra, crear, nuevas }: { c: Contexto; alcance: Alcance; todas: readonly Jornada[]; lista: readonly Jornada[]; filtra: boolean; crear: DatosJornadas | null; nuevas?: Set<number> }) {
  const hoy = hoyDe(c), ciudad = ciudadDe(c), van = new Set(lista.map((j) => j.n)), { config } = c.w, personas = (j: Jornada) => j.paneles.reduce((n, p) => n + p.turnos.flat().length, 0);
  const dias = [...new Set([...config.dias, ...todas.map((j) => j.dia)])].sort().filter((d) => !filtra || lista.some((j) => j.dia === d));
  const bloque = (j: Jornada) => {
    const E = nuevas ? { nombre: "Propuesta", clase: "chip c-info" } : ESTADO_JORNADA[estadoJornada(c, j)], h = nuevas ? 0 : huecosDe(j), lugares = enumerar(j.ciudades.map(ciudad));
    const dentro = <><span className="en-ver">{j.horario === "m" ? "Mañana" : "Tarde"}</span><span className="en-b1"><b>{j.codigo}</b><span className={E.clase}>{E.nombre}</span></span><span className="en-b2">{lugares || "Sin ciudades"}</span><span className="en-suave">{NOMBRE_PUBLICO[j.publico]} · {cuantas(j.paneles.length, "panel", "paneles")} · {cuantas(personas(j), "persona", "personas")}</span>{h ? <span className="en-b3"><TriangleAlert />{h === 1 ? "Falta 1 puesto del equipo" : `Faltan ${h} puestos del equipo`}</span> : null}</>;
    return nuevas ? <div className="en-jorn">{dentro}</div> : <Link className={estadoJornada(c, j) === "cur" ? "en-jorn curso" : "en-jorn"} href={`${RUTA}/${j.n}${["fin", "cer"].includes(estadoJornada(c, j)) ? "?ver=general" : ""}`} aria-label={`${j.codigo}, ${cuando(j)}, ${lugares}`}>{dentro}</Link>;
  };
  const hora = (h: string) => `${horaLegible(h)} a ${horaLegible(finDe(config, h))}`;
  return (
    <section className="caja tb-caja" aria-label="Jornadas"><div className="tb-cab" role="status"><b>{cuantas(lista.length, "jornada", "jornadas")} y {cuantas(lista.reduce((n, j) => n + personas(j), 0), "persona", "personas")}</b></div>
      {!dias.length ? <NadieCoincide limpiar={RUTA} /> : <div className="en-cal">
        <div className="en-solo-ancho" /><div className="en-calcab m en-solo-ancho"><Sun /><div><b>Mañana, egresados</b><span className="en-suave">{hora(config.m)}</span></div></div><div className="en-calcab t en-solo-ancho"><Sunset /><div><b>Tarde, de colegio</b><span className="en-suave">{hora(config.t)}</span></div></div>
        {dias.map((d) => <div key={d} className="en-dia"><div className="en-fecha"><b>{nombreDia(d)}</b><span className="en-suave">{diaMes(d)}</span>{d === hoy ? <b className="en-hoy">Hoy</b> : null}</div>
          {(["m", "t"] as const).map((h) => {
            const j = todas.find((x) => x.dia === d && x.horario === h), nombre = h === "m" ? "Mañana" : "Tarde";
            return <div key={h} className="en-celda">{j ? (!alcance.paises.includes(j.pais) ? <div className="en-hueco ajeno"><span className="en-ver">{nombre}:&nbsp;</span>Otro país</div> : van.has(j.n) ? bloque(j) : <div className="en-hueco en-solo-ancho">–</div>)
              : crear?.dias.includes(d) ? <CrearJornada datos={crear} dia={d} horario={h} clase="en-libre" etiqueta={`Crear una jornada el ${diaLargo(d)} en la ${nombre.toLowerCase()}`}><Plus /><span className="en-ver">{nombre}: </span>Libre</CrearJornada> : <div className="en-hueco en-solo-ancho">–</div>}</div>;
          })}</div>)}
      </div>}
    </section>
  );
}

function Propuesta({ c, alcance }: Props) {
  if (misJornadas(c, alcance).length) return <Marco titulo="Propuesta de jornadas" detalle="Ya hay jornadas creadas."><Vacio icono={<CircleCheck />} titulo="Las jornadas ya están creadas" texto="Puedes editarlas, crear otras o llenar los turnos libres."><Link className="btn btn-borde" href={RUTA}>Ver las jornadas</Link></Vacio></Marco>;
  const p: Repartida = proponerPara(c, alcance), js = p.jornadas, de = (x: string) => js.filter((j) => j.publico === x).length, raras = js.filter((j) => j.horario === "m" && j.publico !== "bac"), tardes = js.filter((j) => j.horario === "t" && j.publico !== "col"), total = p.puestos + p.sin.length, mixtas = de("mix");
  const cifras = [
    ["Con turno", cifra(p.puestos), `de ${cuantas(total, "persona", "personas")}`], ["Jornadas", cifra(js.length), `${de("bac")} de egresados, ${de("col")} de colegio${mixtas ? ` y ${cuantas(mixtas, "mixta", "mixtas")}` : ""}`],
    ["Paneles", cifra(js.reduce((n, j) => n + j.paneles.length, 0)), `De ${c.w.config.tur * c.w.config.por} personas`], ["Sin turno", cifra(p.sin.length), p.sin.length ? "Agrega días o paneles" : "Todas tienen lugar"],
  ] as const;
  return (
    <Marco titulo="Propuesta de jornadas" detalle="Revisa cómo quedarían y confirma." acciones={<><Link className="btn btn-borde" href={RUTA}>Descartar</Link><ConfirmarPropuesta revision={c.agenda.revision} huella={huellaDe(p)} jornadas={js.length} puestos={p.puestos} sin={p.sin.length} /></>}>
      <div className="aviso-info"><Info /><div><b>Esto es una propuesta.</b><p className="en-p">No se crea nada hasta que la confirmes, y no se envía ningún correo.</p></div></div>
      {raras.length ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>{raras.length === 1 ? "Una jornada de la mañana tiene" : `${raras.length} jornadas de la mañana tienen`} estudiantes de colegio</b><p className="en-p">{enumerar(raras.map((j) => j.codigo))}. Las tardes no alcanzan para todos los de colegio. Si no quieres cruzarlos con sus clases, agrega días en Configuración.</p></div></div> : null}
      {tardes.length ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>{tardes.length === 1 ? "Una jornada de la tarde es" : `${tardes.length} jornadas de la tarde son`} de egresados</b><p className="en-p">{enumerar(tardes.map((j) => j.codigo))}. Las mañanas no alcanzan para todos.</p></div></div> : null}
      <section className="caja en-cifras" aria-label="Resumen de la propuesta">{cifras.map(([n, v, d], i) => <div key={n} className="en-cifra"><span>{n}</span><b className={i === 3 && p.sin.length ? "en-pend" : undefined}>{v}</b><span>{d}</span></div>)}</section>
      <Dias c={c} alcance={alcance} todas={[...(c.agenda.jornadas ?? []), ...js]} lista={js} filtra={false} crear={null} nuevas={new Set(js.map((j) => j.n))} />
    </Marco>
  );
}

// ---------- Listas ----------

function Paginas({ cuenta, f }: { cuenta: number; f: Filtros }) {
  const paginas = Math.max(1, Math.ceil(cuenta / TAM)), pagina = Math.min(f.pagina, paginas), ir = (n: number) => `${RUTA}${aQuery({ ...f, pagina: n })}`;
  return cuenta > TAM ? (
    <nav className="tb-pie" aria-label="Páginas"><span>{cifra((pagina - 1) * TAM + 1)} a {cifra(Math.min(cuenta, pagina * TAM))} de {cifra(cuenta)}</span>
      <span className="tb-paginas"><span>Página {cifra(pagina)} de {cifra(paginas)}</span>{pagina > 1 ? <Link className="btn btn-texto" href={ir(pagina - 1)}>Anterior</Link> : null}{pagina < paginas ? <Link className="btn btn-texto" href={ir(pagina + 1)}>Siguiente</Link> : null}</span></nav>
  ) : null;
}
function pagina<T>(l: T[], f: Filtros): T[] { const i = (Math.min(f.pagina, Math.max(1, Math.ceil(l.length / TAM))) - 1) * TAM; return l.slice(i, i + TAM); }
const textoTurno = (t: Turno) => `${t.j.codigo}, ${diaBreve(t.j.dia)}, ${horaLegible(t.hora)}`;

function SinTurno({ c, alcance, f, permisos }: Props) {
  const hay = misJornadas(c, alcance).length > 0, todos = sinTurno(c, alcance), faltaron = todos.filter((x) => x.motivo === "falto").length, destinos = permisos.organiza ? destinosDe(c, alcance) : [];
  const lista = todos.filter((x) => (!f.pais || x.p.pais === f.pais) && (!f.ciudad || x.p.lugar === f.ciudad) && (!f.motivo || x.motivo === f.motivo) && (!f.estudios || x.p.egresado === (f.estudios === "bac")) && coincide(f.q, nombreDe(x.p), x.p.radicado, x.p.ciudad));
  return (
    <Marco activa="sin" pendientes={hay ? todos.length : 0} acciones={permisos.organiza && hay && todos.length > faltaron ? <LlenarTurnos revision={c.agenda.revision} /> : null}>
      <FiltrosUrl accion={RUTA} fijos={{ vista: "sin" }} cuenta={lista.length} unidad={["persona", "personas"]} busca={{ nombre: "q", placeholder: "Nombre, número o ciudad" }} valores={{ q: f.q, pais: f.pais, ciudad: f.ciudad, motivo: f.motivo, estudios: f.estudios }}
        grupos={[grupoLugar(c, alcance), { titulo: "Persona", campos: [{ nombre: "motivo", etiqueta: "Motivo", tipo: "lista", opciones: MOTIVOS.map((m) => ({ id: m, nombre: NOMBRE_MOTIVO[m].nombre })) }, { nombre: "estudios", etiqueta: "Estudios", tipo: "lista", opciones: [{ id: "bac", nombre: "Egresado" }, { id: "col", nombre: "De colegio" }] }] }]} />
      <section className="caja tb-caja" aria-label="Personas sin turno">
        <div className="tb-cab" role="status"><b>{cuantas(lista.length, "persona", "personas")}</b>{todos.length ? <span className="en-suave">{cifra(todos.length - faltaron)} sin turno y {cifra(faltaron)} que no asistieron</span> : null}</div>
        {!todos.length ? <div className="estado"><CircleCheck /><h2 className="h-caja">Todas las personas tienen turno</h2></div> : !lista.length ? <NadieCoincide limpiar={`${RUTA}?vista=sin`} /> : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de personas sin turno"><table className="tbl tb">
            <thead><tr><th scope="col">Persona</th><th scope="col">Ciudad</th><th scope="col">Estudios</th><th scope="col">Motivo</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{pagina(lista, f).map((x) => (
              <tr key={x.p.id}>
                <td className="tb-pri"><b>{nombreDe(x.p)}</b><span className="sub-celda">{x.p.radicado}</span></td><td>{x.p.ciudad}<span className="sub-celda">{NOMBRE_PAIS[x.p.pais]}</span></td><td>{x.p.grado}</td>
                <td><span className={NOMBRE_MOTIVO[x.motivo].clase}>{NOMBRE_MOTIVO[x.motivo].nombre}</span>{x.turno ? <span className="sub-celda">{textoTurno(x.turno)}</span> : null}</td>
                <td className="tb-fin"><AccionesPersona quien={{ p: aQuien(x.p), de: x.turno ? { n: x.turno.j.n, p: x.turno.p, s: x.turno.s, falto: true, texto: textoTurno(x.turno) } : null }} destinos={destinos} cupo={c.w.config.por} organiza={permisos.organiza} revision={c.agenda.revision} /></td>
              </tr>))}</tbody>
          </table></div>)}
        <Paginas cuenta={lista.length} f={f} />
      </section>
    </Marco>
  );
}
/** Solo lo que hace falta para moverla: al navegador no llega nada más. */
export const aQuien = ({ id, nombres, apellidos, pais, ciudad, lugar, egresado }: { id: string; nombres: string; apellidos: string; pais: Jornada["pais"]; ciudad: string; lugar: string; egresado: boolean }) => ({ id, nombres, apellidos, pais, ciudad, lugar, egresado });

function Jurados({ c, alcance, f, permisos }: Props) {
  const datos = (id: string) => c.agenda.jurados[id] ?? { org: "", tel: "" }, hoy = hoyDe(c), organizaciones = [...new Set([...c.jurados.keys()].map((id) => datos(id).org).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const puestos = new Map<string, { j: Jornada; p: number; k: (typeof PUESTOS)[number] }[]>();
  for (const j of c.agenda.jornadas ?? []) j.paneles.forEach((x, p) => PUESTOS.forEach((k) => x.equipo[k].forEach((u) => { const l = puestos.get(u) ?? []; l.push({ j, p, k }); puestos.set(u, l); })));
  const todos = [...c.jurados.values()].filter((u) => u.activo || puestos.has(u.id)), lista = todos.filter((u) => (!f.org || datos(u.id).org === f.org) && (!f.puesto || puestos.get(u.id)?.some((x) => x.k === f.puesto)) && coincide(f.q, u.nombre, datos(u.id).org));
  return (
    <Marco activa="jurados" pendientes={pendientes(c, alcance)} acciones={permisos.usuarios ? <Link className="btn btn-primario" href="/admin/usuarios?rol=jurado"><UserPlus />Agregar en Usuarios</Link> : null}>
      <FiltrosUrl accion={RUTA} fijos={{ vista: "jurados" }} cuenta={lista.length} unidad={["jurado", "jurados"]} busca={{ nombre: "q", placeholder: "Nombre u organización" }} valores={{ q: f.q, puesto: f.puesto, org: f.org }}
        grupos={[{ titulo: "Jurado", campos: [{ nombre: "puesto", etiqueta: "Puesto", tipo: "lista", opciones: PUESTOS.map((k) => ({ id: k, nombre: NOMBRE_PUESTO[k] })) }, { nombre: "org", etiqueta: "Organización", tipo: "lista", opciones: organizaciones.map((o) => ({ id: o, nombre: o })) }] }]} />
      <section className="caja tb-caja" aria-label="Jurados"><div className="tb-cab" role="status"><b>{cuantas(lista.length, "jurado", "jurados")}</b></div>
        {!todos.length ? <div className="estado"><UserPlus /><h2 className="h-caja">Todavía no hay jurados</h2><p className="t-vacio">Se crean en Usuarios, con el rol Jurado. Luego se asignan en cada jornada.</p></div> : !lista.length ? <NadieCoincide limpiar={`${RUTA}?vista=jurados`} /> : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de jurados"><table className="tbl tb">
            <thead><tr><th scope="col">Persona</th><th scope="col">Contacto</th><th scope="col">Próxima jornada</th><th scope="col">Participa en</th>{permisos.organiza ? <th scope="col"><span className="solo-lector">Acciones</span></th> : null}</tr></thead>
            <tbody>{pagina(lista, f).map((u) => { const l = puestos.get(u.id) ?? [], sigue = l.find((x) => x.j.dia >= hoy), d = datos(u.id); return (
              <tr key={u.id}><td className="tb-pri"><b>{u.nombre}</b><span className="sub-celda">{u.activo ? d.org || "Sin organización" : "Cuenta desactivada"}</span></td>
                <td>{permisos.organiza ? <>{d.tel || "Sin celular"}<span className="sub-celda">{u.correo}</span></> : "Dato reservado"}</td>
                <td>{sigue ? <>{sigue.j.codigo}, {nombrePanel(sigue.p)}<span className="sub-celda">{NOMBRE_PUESTO[sigue.k]} · {diaBreve(sigue.j.dia)}, {sigue.j.horario === "m" ? "mañana" : "tarde"}</span></> : "Ninguna por delante"}</td>
                <td><span className="tb-et">Participa en </span>{cuantas(l.length, "jornada", "jornadas")}</td>
                {permisos.organiza ? <td className="tb-fin"><EditarJurado id={u.id} nombre={u.nombre} org={d.org} tel={d.tel} revision={c.agenda.revision} /></td> : null}</tr>); })}</tbody>
          </table></div>)}
        <Paginas cuenta={lista.length} f={f} />
      </section>
    </Marco>
  );
}

function Configuracion({ c, alcance, permisos }: Props) {
  const k = c.w.config, js = c.agenda.jornadas ?? [], d = descansoDe(k, k.m), datos = [
    ["Días", k.dias.length ? `${diaBreve(k.dias[0]!)} al ${diaBreve(k.dias.at(-1)!)}, ${cuantas(k.dias.length, "día", "días")}` : "Sin días"], ["Mañana, egresados", `${horaLegible(k.m)} a ${horaLegible(finDe(k, k.m))}`], ["Tarde, de colegio", `${horaLegible(k.t)} a ${horaLegible(finDe(k, k.t))}`],
    ["Turnos", `${k.tur} de ${k.dur} minutos`], ["Personas por turno", String(k.por)], ["Paneles por jornada", `Hasta ${k.pan}`], ["Conexión del equipo", `${k.ali} minutos antes`], ["Descanso", d ? `${k.dmi} minutos después del S${k.des}` : "Sin descanso"], ["Cita de cada persona", `${k.cit} minutos antes`],
  ];
  return (
    <Marco activa="config" pendientes={pendientes(c, alcance)} acciones={permisos.configura ? <EditarConfig config={k} revision={c.agenda.revision} dias={diasDeFase(c.fase)} usados={[...new Set(js.map((j) => j.dia))]} calificada={c.leidas.some((n) => n.p1 || n.p2 || n.p3)} /> : null}>
      <section className="caja en-config" aria-labelledby="en-como"><h2 id="en-como" className="h-caja">Cómo se organizan</h2><dl>{datos.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}</dl></section>
      <section className="caja en-config" aria-labelledby="en-preg"><h2 id="en-preg" className="h-caja">Preguntas</h2><ol className="en-guia">{k.preguntas.map((q, i) => <li key={i}><b>{i + 1}</b><div>{q.texto}{q.mide ? <span className="en-suave">Mide: {q.mide}</span> : null}</div></li>)}</ol></section>
    </Marco>
  );
}
