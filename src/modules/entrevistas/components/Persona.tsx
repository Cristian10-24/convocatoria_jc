"use client";
// Dar turno, mover o reprogramar a una persona, y lo que se puede hacer con ella desde una lista.
import { CalendarClock, Circle, CircleAlert, CircleDot, LoaderCircle, TriangleAlert, UserRound, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { admite, avisosDe, type Libre } from "../agenda";
import { cuantas, diaBreve, horaLegible, nombreDe, nombrePanel, NOMBRE_PUBLICO, sinPunto, type Jornada, type Persona } from "../config";
import { rutaFicha } from "./ruta";
import { useCambio } from "./useCambio";

export type LibreVista = Libre & { /** Quiénes están: «Cali» o «Varias ciudades». */ lugar: string };
/** Una jornada con lugares libres. */
export type Destino = Pick<Jornada, "n" | "codigo" | "pais" | "ciudades" | "dia" | "horario" | "publico"> & { nombres: string[]; libres: LibreVista[] };
export type AQuien = Pick<Persona, "id" | "nombres" | "apellidos" | "pais" | "ciudad" | "lugar" | "egresado">;

export type Moviendo = { p: AQuien; /** Dónde está, o a cuál no asistió. */ de: { n: number; p: number; s: number; texto: string; falto: boolean } | null };
export function Mover({ quien: { p, de }, destinos, cupo, revision, alCerrar }: { quien: Moviendo; destinos: Destino[]; cupo: number; revision: number; alCerrar: () => void }) {
  const lista = destinos.filter((j) => j.pais === p.pais), primera = lista.find((j) => j.ciudades.includes(p.lugar) && admite(j, p) && j.n !== de?.n) ?? lista.find((j) => j.ciudades.includes(p.lugar)) ?? lista[0];
  const libresEn = (j: Destino | undefined) => (j?.libres ?? []).filter((x) => !(de && !de.falto && de.n === j!.n && de.p === x.p && de.s === x.s)), clave = (x: Libre | undefined) => (x ? `${x.p}-${x.s}` : "");
  const [n, setN] = useState(primera?.n ?? 0), [lugar, setLugar] = useState(clave(libresEn(primera)[0])), [todos, setTodos] = useState(false), { ocupado, error, setError, guardar } = useCambio();
  const j = lista.find((x) => x.n === n), libres = libresEn(j), elegido = libres.find((x) => clave(x) === lugar), nombre = nombreDe(p), verbo = de ? (de.falto ? "Reprogramar" : "Mover") : "Dar turno";
  const avisos = j ? avisosDe({ ...p } as Persona, j as unknown as Jornada, (l) => j.nombres[j.ciudades.indexOf(l)] ?? "") : [], ver = todos ? libres : libres.slice(0, 14);
  return (
    <Cajon abierto alCerrar={alCerrar} etiquetaCerrar="Cerrar sin guardar" titulo={<><h2>{verbo} a {nombre}</h2><p className="en-suave">{de ? `${de.falto ? "No asistió: " : "Ahora: "}${sinPunto(de.texto)}. ` : ""}{sinPunto(p.ciudad)}, {p.egresado ? "bachiller" : "de colegio"}.</p></>}
      pie={<><div className="en-pie" aria-live="polite">
        {avisos.length ? <div className="d-alerta"><TriangleAlert /><div>{avisos.map((t) => <p key={t}>{t}</p>)}</div></div> : null}
        {error ? <div className="aviso-err" role="alert"><CircleAlert /><span>{error}</span></div> : null}</div>
        <button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="btn btn-primario" disabled={!elegido || ocupado} onClick={() => void guardar({ accion: "mover", revision, id: p.id, de: de?.n ?? null, n, p: elegido!.p, s: elegido!.s }, alCerrar)}>{ocupado ? <LoaderCircle className="giro" /> : null}{avisos.length ? "Mover de todos modos" : de ? verbo : "Dar este turno"}</button></>}>
      {!lista.length ? <p className="t-vacio">No hay jornadas con lugar en su país. Crea una nueva.</p> : <>
        <label className="campo"><span className="lbl">Jornada</span><select className="input input-sm" value={n} onChange={(e) => { const v = Number(e.target.value); setN(v); setLugar(clave(libresEn(lista.find((x) => x.n === v))[0])); setTodos(false); setError(""); }}>
          {lista.map((x) => <option key={x.n} value={x.n}>{x.codigo}, {diaBreve(x.dia)}, {x.horario === "m" ? "mañana" : "tarde"} · {NOMBRE_PUBLICO[x.publico]}</option>)}</select></label>
        {libres.length ? <div role="radiogroup" aria-label="Turnos con lugar" className="en-opciones">{ver.map((x) => { const si = clave(x) === lugar; return (
          <button key={clave(x)} type="button" role="radio" aria-checked={si} className={si ? "en-opcion elegida" : "en-opcion"} onClick={() => setLugar(clave(x))}>{si ? <CircleDot /> : <Circle />}<span><b>{nombrePanel(x.p)}, S{x.s} · {horaLegible(x.hora)}</b><span className="en-suave">{x.hay ? `${sinPunto(x.lugar)}. Hay ${x.hay} de ${cupo}` : "Turno vacío"}</span></span></button>
        ); })}</div> : <p className="t-vacio">No hay turnos libres en esta jornada. Prueba con otra o crea una nueva.</p>}
        {libres.length > ver.length ? <button type="button" className="btn btn-texto" onClick={() => setTodos(true)}>Ver {cuantas(libres.length - ver.length, "turno más", "turnos más")}</button> : null}
      </>}
    </Cajon>
  );
}

export function AccionesPersona({ quien, destinos, cupo, organiza, revision }: { quien: Moviendo; destinos: Destino[]; cupo: number; organiza: boolean; revision: number }) {
  const router = useRouter(), [abierto, setAbierto] = useState<"" | "mover" | "no">(""), { ocupado, error, setError, guardar } = useCambio(), nombre = nombreDe(quien.p), falto = Boolean(quien.de), texto = falto ? "Reprogramar" : "Dar turno", cerrar = () => setAbierto("");
  return (
    <div className="en-acc">
      {organiza ? <button type="button" className="btn btn-borde en-solo-ancho" aria-label={`${texto} a ${nombre}`} onClick={() => setAbierto("mover")}>{texto}</button> : null}
      <MenuAcciones etiqueta={`Más acciones de ${nombre}`} acciones={[
        ...(organiza ? [{ texto, icono: <CalendarClock />, hacer: () => setAbierto("mover") }] : []), { texto: "Ver la ficha", icono: <UserRound />, hacer: () => router.push(rutaFicha(quien.p.id)) },
        ...(organiza && falto ? [{ texto: "No reprogramar", icono: <UserX />, peligro: true, hacer: () => { setError(""); setAbierto("no"); } }] : []),
      ]} />
      {abierto === "mover" ? <Mover quien={quien} destinos={destinos} cupo={cupo} revision={revision} alCerrar={cerrar} /> : null}
      {abierto === "no" ? <Confirmacion titulo={`¿No reprogramar a ${nombre}?`} texto="Queda sin entrevista, así que no pasa a la selección final. Se guarda en el historial con tu nombre." boton="No reprogramar" icono={<UserX />} peligro ocupado={ocupado} error={error} alCerrar={cerrar} alConfirmar={() => void guardar({ accion: "noReprogramar", revision, id: quien.p.id }, cerrar)} /> : null}
    </div>
  );
}
