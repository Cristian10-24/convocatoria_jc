"use client";

// Paso 1 rediseñado (Uruguay 2027): bienvenida con foto y la pregunta de la ciudad con las ciudades sede destacadas.
// Es solo presentación: guarda los mismos datos que PasoCiudad (`ciudad` y, si no está en la lista, `ciudadOtra`)
// con la misma función `cambiar`, y los errores son los del validador (aquí solo cambia el texto que se muestra).
// "Vivo en otra ciudad" despliega el resto de la lista con su buscador y «Mi ciudad no está en la lista».
import { useMemo, useState, type Ref } from "react";
import { MensajeError } from "@/shared/ui/Campos";
import Icono from "@/shared/ui/Icono";
import { IU } from "../config/interfaz";
import type { DefinicionPais, InicioPais, TextoRico } from "../config/tipos";
import { CIUDAD_OTRA, ciudadesDelPais, ciudadesParaElegir, type Borrador, type Errores } from "../schema";

const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Texto con partes en negrita; {q} se reemplaza por lo buscado. */
export function Rico({ texto, q = "" }: { texto: TextoRico; q?: string }) {
  return <>{texto.map((p, k) => (typeof p === "string" ? <span key={k}>{p.replace("{q}", q)}</span> : <strong key={k}>{p.b}</strong>))}</>;
}

/** Foto y textos de bienvenida. También los usa la página de espera (HTML estático) mientras carga el formulario. */
export function Bienvenida({ inicio, titulo, espera = false }: { inicio: InicioPais; titulo?: Ref<HTMLHeadingElement>; espera?: boolean }) {
  return (
    <section className="p1-bien" aria-labelledby={espera ? undefined : "f-titulo"}>
      <picture className="p1-foto">
        <source media="(min-width: 761px)" srcSet={inicio.foto.escritorio} width={900} height={600} />
        <img src={inicio.foto.movil} alt={espera ? "" : inicio.foto.alt} width={1000} height={220} decoding="async" />
      </picture>
      <div className="p1-texto">
        <p className="p1-becas">{inicio.becas}</p>
        {espera ? <p className="ft">{inicio.titulo}</p> : <h1 id="f-titulo" className="ft" ref={titulo} tabIndex={-1}>{inicio.titulo}</h1>}
        <p className="p1-desc"><Rico texto={inicio.descripcion} /></p>
        <ul className="p1-benef">
          {inicio.beneficios.map((b) => <li key={b.texto}><Icono nombre={b.icono} />{b.texto}</li>)}
        </ul>
      </div>
    </section>
  );
}

type Props = {
  def: DefinicionPais;
  inicio: InicioPais;
  datos: Borrador;
  errores: Errores;
  paisMed: string;
  titulo: Ref<HTMLHeadingElement>;
  cambiar: (campo: string, valor: string, mas?: Borrador) => void;
};

export default function PasoInicio({ def, inicio, datos, errores, paisMed, titulo, cambiar }: Props) {
  const elegida = datos.ciudad ?? "";
  const ciudades = useMemo(() => ciudadesParaElegir(def, elegida), [def, elegida]);
  // Las ciudades destacadas salen de `inicio.principales` (en su orden) y, después, las sedes agregadas en el panel; el resto
  // va en "Vivo en otra ciudad".
  const destacadas = useMemo(() => [...new Set([...inicio.principales, ...ciudadesDelPais(def).filter((c) => c.esSede).map((c) => c.ciudad)])], [def, inicio]);
  const principales = destacadas.flatMap((n) => ciudades.filter((c) => c.ciudad === n));
  const otras = ciudades.filter((c) => !destacadas.includes(c.ciudad));
  const noListada = elegida === CIUDAD_OTRA;
  const esPrincipal = principales.some((c) => c.ciudad === elegida);
  const esOtra = !!elegida && !esPrincipal;

  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  // Si falta escribir la ciudad, el panel se abre para que el campo con el error quede a la vista.
  const [errorVisto, setErrorVisto] = useState(errores.ciudadOtra);
  if (errores.ciudadOtra !== errorVisto) {
    setErrorVisto(errores.ciudadOtra);
    if (errores.ciudadOtra) setAbierto(true);
  }

  const coincide = (c: string) => normal(c).includes(normal(busqueda));
  // La ciudad elegida sigue a la vista aunque no coincida con lo que se escribe en el buscador.
  const visibles = busqueda ? otras.filter((c) => coincide(c.ciudad) || c.ciudad === elegida) : otras;
  const sinResultados = !!busqueda && !otras.some((c) => coincide(c.ciudad));
  const errorCiudad = errores.ciudad;

  const elegirPrincipal = (ciudad: string) => {
    cambiar("ciudad", ciudad, { ciudadOtra: "" });
    setAbierto(false);
    setBusqueda("");
  };
  const elegir = (ciudad: string) => cambiar("ciudad", ciudad, { ciudadOtra: "" });
  // Si buscó y no la encontró, lo que escribió pasa al campo de texto (no hay que escribirlo dos veces).
  const elegirNoListada = () => cambiar("ciudad", CIUDAD_OTRA, { ciudadOtra: datos.ciudadOtra || (sinResultados ? busqueda.trim() : "") });
  const alternar = () => {
    if (abierto) {
      setAbierto(false);
      setBusqueda("");
      return;
    }
    setAbierto(true);
    // Abrir "otra ciudad" desmarca la ciudad sede elegida (y quita el aviso de "seleccioná tu ciudad").
    if (esPrincipal || errorCiudad) cambiar("ciudad", "", { ciudadOtra: "" });
  };

  const clase = (base: string, sel: boolean) => [base, sel ? "is-sel" : "", errorCiudad ? "is-error" : ""].filter(Boolean).join(" ");
  const elegidaTexto = noListada ? datos.ciudadOtra?.trim() || inicio.noListada : elegida;

  return (
    <>
      <Bienvenida inicio={inicio} titulo={titulo} />
      <hr className="p1-sep" />
      <div className="p1-inv">
        <p className="p1-inv-t"><span className="p1-inv-ic"><Icono nombre="reloj" /></span>{inicio.invitacion.titulo}</p>
        <p className="p1-inv-p"><Rico texto={inicio.invitacion.texto} /></p>
      </div>

      <div className="p1-preg" data-campo="ciudad">
        <div className="p1-preg-t">
          <h2 id="p1-pregunta">{inicio.pregunta}</h2>
          <p>{inicio.ayuda}</p>
          {errorCiudad ? <MensajeError id="f-ciudad-error">{inicio.errores.ciudad}</MensajeError> : null}
        </div>

        <div className="p1-sedes" role="radiogroup" aria-labelledby="p1-pregunta" aria-describedby={errorCiudad ? "f-ciudad-error" : undefined}>
          {principales.map((c) => (
            <label key={c.ciudad} className={clase("ciu", elegida === c.ciudad)} data-track="ciudad_seleccionada" data-otra="false" data-ciudad={c.ciudad} data-pais={paisMed}>
              <input className="solo-lector" type="radio" name="ciudad" value={c.ciudad} checked={elegida === c.ciudad} onChange={() => elegirPrincipal(c.ciudad)} />
              {c.ciudad}
            </label>
          ))}
        </div>

        <button type="button" className={clase("ciu otra", esOtra) + (abierto ? " is-abierto" : "")} aria-expanded={abierto} aria-controls="otras-ciudades" onClick={alternar}>
          <span className="p1-otra-t">{inicio.otraCiudad}{esOtra && !abierto ? <span className="p1-otra-v">: {elegidaTexto}</span> : null}</span>
          <Icono nombre="abajo" clase="p1-chev" />
        </button>

        {abierto ? (
          <div id="otras-ciudades" className="p1-panel">
            <div className="ciu-buscar">
              <Icono nombre="buscar" />
              <input type="search" className="input" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder={inicio.buscar}
                aria-label={inicio.buscar} aria-controls="ciu-lista" autoComplete="off" enterKeyHint="search" />
            </div>
            <div id="ciu-lista" className="ciu-lista" role="radiogroup" aria-label={inicio.otraCiudad}>
              {visibles.map((c) => (
                <label key={c.ciudad} className={clase("op", elegida === c.ciudad)} data-track="ciudad_seleccionada" data-otra="false" data-ciudad={c.ciudad} data-pais={paisMed}>
                  <input className="solo-lector" type="radio" name="ciudad" value={c.ciudad} checked={elegida === c.ciudad} onChange={() => elegir(c.ciudad)} />
                  <span className="ciu-marca" aria-hidden="true" />
                  <span>{c.ciudad}</span>
                </label>
              ))}
              {sinResultados ? <p className="ayuda ciu-vacio" role="status"><Rico texto={inicio.sinResultados} q={busqueda.trim()} /></p> : null}
            </div>
            <label className={clase("op ciu-otra", noListada)} data-track="ciudad_seleccionada" data-otra="true" data-pais={paisMed}>
              <input className="solo-lector" type="radio" name="ciudad" value={CIUDAD_OTRA} checked={noListada} onChange={elegirNoListada} />
              <span className="ciu-marca" aria-hidden="true" />
              <span>{IU.ciudad.noEsta}</span>
            </label>

            {noListada ? (
              <div className="campo p1-manual" data-campo="ciudadOtra">
                <label className="lbl" htmlFor="f-ciudadOtra">{inicio.manual.etiqueta}</label>
                <input id="f-ciudadOtra" name="ciudadOtra" className={errores.ciudadOtra ? "input is-error" : "input"} type="text" autoComplete="address-level2" maxLength={80}
                  placeholder={inicio.manual.placeholder} value={datos.ciudadOtra ?? ""} onChange={(e) => cambiar("ciudadOtra", e.target.value)}
                  aria-required="true" aria-invalid={errores.ciudadOtra ? true : undefined} aria-describedby={errores.ciudadOtra ? "f-ciudadOtra-error" : undefined} />
                {errores.ciudadOtra ? <MensajeError id="f-ciudadOtra-error">{inicio.errores.manual}</MensajeError> : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
