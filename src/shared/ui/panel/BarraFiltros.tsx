"use client";
// Búsqueda, botón «Filtros» y etiquetas de lo aplicado. Un solo botón abre todos los filtros en un panel lateral, así
// que agregar uno nuevo no ocupa más pantalla: basta con sumarlo a `grupos`. Los cambios se aplican al momento.
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import Cajon from "./Cajon";

export type OpcionFiltro = { id: string; nombre: string; /** Solo se ofrece con este valor en el campo `depende`. */ grupo?: string };
export type CampoFiltro = {
  nombre: string;
  etiqueta: string;
  tipo: "lista" | "fecha" | "texto";
  opciones?: OpcionFiltro[];
  sugerencias?: string[];
  /** Campo del que dependen las opciones: al cambiarlo, este se limpia. */
  depende?: string;
};
export type GrupoFiltros = { titulo: string; campos: CampoFiltro[] };
export type ValoresFiltros = Record<string, string | undefined>;
export type OrdenFiltros = { nombre: string; defecto: string; opciones: OpcionFiltro[] };

type Props = {
  grupos: GrupoFiltros[];
  valores: ValoresFiltros;
  alCambiar: (v: ValoresFiltros) => void;
  busca?: { nombre: string; placeholder: string };
  orden?: OrdenFiltros;
  /** Resultados con los filtros actuales. Sin él (tablero, embudo) el botón dice «Ver resultados». */
  cuenta?: number;
  unidad?: readonly [uno: string, varios: string];
  ocupado?: boolean;
};

const numero = new Intl.NumberFormat("es", { useGrouping: "always" });
const fecha = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const textoFecha = (v: string) => { const d = new Date(`${v}T00:00:00Z`); return Number.isNaN(d.getTime()) ? v : fecha.format(d); };

/** Estado propio de un campo de texto o fecha: sigue al valor aplicado sin pisar lo que la persona está escribiendo. */
function useTexto(valor: string) {
  const [texto, setTexto] = useState(valor);
  const [previo, setPrevio] = useState(valor);
  if (valor !== previo) {
    setPrevio(valor);
    if (valor.trim() !== texto.trim()) setTexto(valor);
  }
  return [texto, setTexto] as const;
}

function CampoBusqueda({ valor, placeholder, aplicar }: { valor: string; placeholder: string; aplicar: (v: string) => void }) {
  const [texto, setTexto] = useTexto(valor);
  const ultimo = useRef(aplicar);
  useEffect(() => { ultimo.current = aplicar; });
  useEffect(() => {
    if (texto.trim() === valor.trim()) return;
    const t = window.setTimeout(() => ultimo.current(texto), 400);
    return () => window.clearTimeout(t);
  }, [texto, valor]);
  return (
    <div className="busqueda" role="search">
      <Search />
      <input type="search" aria-label="Buscar" placeholder={placeholder} value={texto} maxLength={80} autoComplete="off" enterKeyHint="search"
        onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") aplicar(texto); }} />
    </div>
  );
}

function CampoLibre({ campo, valor, aplicar }: { campo: CampoFiltro; valor: string; aplicar: (v: string) => void }) {
  const id = useId();
  const [texto, setTexto] = useTexto(valor);
  const clase = valor ? "input input-sm aplicado" : "input input-sm";
  if (campo.tipo === "fecha") {
    return (
      <input aria-label={campo.etiqueta} type="date" className={clase} value={texto}
        onChange={(e) => {
          const v = e.target.value;
          setTexto(v);
          // Al escribir el año a mano pasan valores como 0002: se espera a que esté completo.
          if (!v || Number(v.slice(0, 4)) >= 2000) aplicar(v);
        }} />
    );
  }
  const enviar = () => { if (texto.trim() !== valor.trim()) aplicar(texto); };
  return (
    <>
      <input aria-label={campo.etiqueta} className={clase} value={texto} maxLength={80} autoComplete="off" placeholder="Cualquiera"
        list={campo.sugerencias ? id : undefined} onChange={(e) => setTexto(e.target.value)} onBlur={enviar}
        onKeyDown={(e) => { if (e.key === "Enter") enviar(); }} />
      {campo.sugerencias ? <datalist id={id}>{campo.sugerencias.map((s) => <option key={s} value={s} />)}</datalist> : null}
    </>
  );
}

export default function BarraFiltros({ grupos, valores, alCambiar, busca, orden, cuenta, unidad, ocupado }: Props) {
  const [abierto, setAbierto] = useState(false);
  const visibles = grupos.map((g) => ({ ...g, campos: g.campos.filter((c) => c.tipo !== "lista" || (c.opciones?.length ?? 0) > 0) })).filter((g) => g.campos.length);
  const campos = visibles.flatMap((g) => g.campos);
  const aplicados = campos.filter((c) => valores[c.nombre]);
  const n = aplicados.length;

  const poner = (nombre: string, v: string) => {
    const nuevos: ValoresFiltros = { ...valores, [nombre]: v || undefined };
    for (const c of campos) if (c.depende === nombre) nuevos[c.nombre] = undefined;
    alCambiar(nuevos);
  };
  const limpiar = () => alCambiar({ ...valores, ...Object.fromEntries(campos.map((c) => [c.nombre, undefined])) });
  const textoDe = (c: CampoFiltro) => {
    const v = valores[c.nombre]!;
    return `${c.etiqueta}: ${c.tipo === "lista" ? (c.opciones?.find((o) => o.id === v)?.nombre ?? v) : c.tipo === "fecha" ? textoFecha(v) : v}`;
  };
  const verResultados = cuenta === undefined || !unidad ? "Ver resultados" : cuenta ? `Ver ${numero.format(cuenta)} ${unidad[cuenta === 1 ? 0 : 1]}` : "Sin resultados";
  const selectOrden = orden ? (
    <select aria-label="Ordenar por" className="input input-sm" value={valores[orden.nombre] ?? orden.defecto} onChange={(e) => poner(orden.nombre, e.target.value === orden.defecto ? "" : e.target.value)}>
      {orden.opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
    </select>
  ) : null;

  return (
    <div className="filtros" aria-busy={ocupado || undefined}>
      <div className="filtros-barra">
        {busca ? <CampoBusqueda valor={valores[busca.nombre] ?? ""} placeholder={busca.placeholder} aplicar={(v) => poner(busca.nombre, v.trim() ? v : "")} /> : null}
        <button type="button" className={n ? "btn btn-borde filtros-boton aplicado" : "btn btn-borde filtros-boton"} aria-haspopup="dialog" onClick={() => setAbierto(true)}
          aria-label={n ? `Filtros, ${n} ${n === 1 ? "aplicado" : "aplicados"}` : "Filtros"}>
          <SlidersHorizontal />Filtros{n ? <span className="filtros-n">{n}</span> : null}
        </button>
        {selectOrden ? <div className="filtros-orden"><span aria-hidden="true">Ordenar por</span>{selectOrden}</div> : null}
      </div>
      {n ? (
        <div className="filtros-chips">
          {aplicados.map((c) => (
            <span key={c.nombre} className="filtro-chip">
              {textoDe(c)}
              <button type="button" className="btn-ico" aria-label={`Quitar el filtro ${textoDe(c)}`} onClick={() => poner(c.nombre, "")}><X /></button>
            </span>
          ))}
          <button type="button" className="btn btn-texto" onClick={limpiar}>Limpiar filtros</button>
        </div>
      ) : null}
      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<h2>Filtros</h2>} etiquetaCerrar="Cerrar los filtros" cerrarFuera
        pie={<>
          <button type="button" className="btn btn-texto" disabled={!n} onClick={limpiar}>Limpiar filtros</button>
          <button type="button" className="btn btn-primario" onClick={() => setAbierto(false)}>{verResultados}</button>
        </>}>
        {visibles.map((g) => (
          <fieldset key={g.titulo} className="filtros-grupo">
            <legend>{g.titulo}</legend>
            {g.campos.map((c) => {
              const v = valores[c.nombre] ?? "";
              const padre = c.depende ? valores[c.depende] : undefined;
              return (
                <label key={c.nombre} className="filtros-campo">
                  <span>{c.etiqueta}</span>
                  {c.tipo === "lista" ? (
                    <select className={v ? "input input-sm aplicado" : "input input-sm"} value={v} onChange={(e) => poner(c.nombre, e.target.value)}>
                      <option value="">Cualquiera</option>
                      {c.opciones?.filter((o) => !padre || !o.grupo || o.grupo === padre).map((o) => <option key={`${o.grupo ?? ""}-${o.id}`} value={o.id}>{o.nombre}</option>)}
                    </select>
                  ) : <CampoLibre campo={c} valor={v} aplicar={(x) => poner(c.nombre, x)} />}
                </label>
              );
            })}
          </fieldset>
        ))}
        {selectOrden ? (
          <fieldset className="filtros-grupo filtros-orden-movil">
            <legend>Orden</legend>
            <label className="filtros-campo"><span>Ordenar por</span>{selectOrden}</label>
          </fieldset>
        ) : null}
      </Cajon>
    </div>
  );
}
