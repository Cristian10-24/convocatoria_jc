"use client";
// Panel lateral para editar un país: estado, fechas en la hora del país y lo que verá el público. No guarda: al tocar
// «Revisar cambios» la pantalla pide confirmación. Los errores se muestran al escribir; el servidor los revisa otra vez.
import { RefreshCw, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { erroresDe, MODOS, normalizar, type CampoFecha, type Modo, type Programacion } from "@/shared/config/calendario";
import type { Etapa } from "@/shared/config/convocatoria";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import type { Conflicto } from "../service";
import { CAMPOS, CORREO, FASES, filasDeCambio } from "../textos";
import VistaPublica, { type Pestana } from "./VistaPublica";

const ZONA: Record<PaisSlug, string> = { col: "hora de Bogotá (UTC−5)", ecu: "hora de Guayaquil (UTC−5)", pan: "hora de Panamá (UTC−5)", uy: "hora de Montevideo (UTC−3)" };
const AYUDA: Partial<Record<CampoFecha, string>> = {
  cierra: "Sin fecha, el país sigue abierto hasta que lo cierres.",
  prorroga: "Hasta esa hora solo envía quien ya había empezado. El estado «En prórroga» se activa solo.",
};

/** Poner apertura a un país en «Muy pronto» es programarlo: el estado pasa a «Programada» a la vista de quien edita. */
const conFecha = (p: Programacion, campo: CampoFecha, valor: string): Programacion =>
  ({ ...p, [campo]: valor || undefined, ...(campo === "abre" && valor && p.modo === "pronto" ? { modo: "programada" as const } : {}) });

type Props = {
  pais: PaisSlug;
  etapa: Etapa;
  /** Lo guardado hoy y lo que la persona lleva escrito. */
  actual: Programacion;
  borrador: Programacion;
  conflicto?: Conflicto;
  ahora: number;
  alCambiar: (p: Programacion) => void;
  alCargarNueva: () => void;
  alSeguir: () => void;
  alRevisar: (p: Programacion) => void;
  alCerrar: () => void;
};

export default function EditorPais({ pais, etapa, actual, borrador, conflicto, ahora, alCambiar, alCargarNueva, alSeguir, alRevisar, alCerrar }: Props) {
  const id = useId();
  const [previa, setPrevia] = useState<Pestana>("pagina");
  const nueva = normalizar(borrador, actual, pais, ahora);
  const errores = erroresDe(nueva, pais, ahora);
  const sinCambios = filasDeCambio(actual, nueva, pais, ahora).length === 0;
  const pestanas: [Pestana, string][] = [["pagina", "Página del país"], ["form", "Formulario"], ...(nueva.cierra && nueva.prorroga ? [["prorroga", "En prórroga"] as [Pestana, string]] : [])];
  const ver = pestanas.some(([p]) => p === previa) ? previa : "pagina";

  return (
    <Cajon abierto alCerrar={alCerrar} etiquetaCerrar="Cerrar sin guardar" clase="cajon-pais"
      titulo={<span className="p-pais"><Bandera pais={pais} /><h2>Editar {NOMBRE_PAIS[pais]}</h2></span>}
      pie={<>
        {sinCambios ? <span className="p-nada">Sin cambios todavía</span> : null}
        <button type="button" className="btn btn-borde" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="btn btn-primario" disabled={sinCambios || Boolean(conflicto) || Object.keys(errores).length > 0} onClick={() => alRevisar(nueva)}>Revisar cambios</button>
      </>}>
      {conflicto ? (
        <div className="p-conflicto" role="alert">
          <TriangleAlert />
          <div>
            <p><b>{conflicto.por} cambió {NOMBRE_PAIS[pais]} mientras editabas.</b> {conflicto.cambio ? `${conflicto.cambio} ` : ""}Tus cambios todavía no se han guardado.</p>
            <div className="p-botones"><button type="button" className="btn btn-borde" onClick={alCargarNueva}><RefreshCw />Cargar la versión nueva</button>
            <button type="button" className="btn btn-texto" onClick={alSeguir}>Seguir con mis cambios</button></div>
          </div>
        </div>
      ) : null}
      <label className="campo"><span className="lbl">Estado</span>
        <select className="input input-sm" value={borrador.modo} aria-describedby={`${id}-modo`} onChange={(e) => alCambiar({ ...borrador, modo: e.target.value as Modo })}>
          {MODOS.map((m) => <option key={m} value={m}>{FASES[m].nombre}</option>)}
        </select>
        <span id={`${id}-modo`} className="ayuda">{FASES[borrador.modo].ayuda}</span>
      </label>
      {CAMPOS.map(({ id: k, nombre }) => (
        <label key={k} className="campo"><span className="lbl">{nombre}</span>
          <input className="input input-sm" type="datetime-local" value={borrador[k] ?? ""} min="2026-01-01T00:00" max="2035-12-31T23:59"
            aria-invalid={errores[k] ? true : undefined} aria-describedby={`${id}-${k}`} onChange={(e) => alCambiar(conFecha(borrador, k, e.target.value))} />
          {errores[k] ? <span id={`${id}-${k}`} className="err" role="alert">{errores[k]}</span>
            : AYUDA[k] && !(k === "cierra" && borrador.cierra) ? <span id={`${id}-${k}`} className="ayuda">{AYUDA[k]}</span> : null}
        </label>
      ))}
      <p className="ayuda p-zona">Fechas en {ZONA[pais]}.</p>
      <div className="campo">
        <label className="p-opcion"><input type="checkbox" checked={borrador.correoUnico === true} aria-describedby={`${id}-correo`} onChange={(e) => alCambiar({ ...borrador, correoUnico: e.target.checked || undefined })} />
          <span className="lbl">{CORREO.opcion}</span></label>
        <span id={`${id}-correo`} className="ayuda">{CORREO.ayuda}</span>
      </div>
      <section aria-labelledby={`${id}-previa`} className="p-publico">
        <h3 id={`${id}-previa`} className="lbl">Lo que verá el público</h3>
        <div role="group" aria-label="Elegir vista previa" className="p-pestanas">
          {pestanas.map(([p, texto]) => <button key={p} type="button" aria-pressed={ver === p} onClick={() => setPrevia(p)}>{texto}</button>)}
        </div>
        <VistaPublica pais={pais} programacion={nueva} etapa={etapa} ver={ver} ahora={ahora} />
      </section>
    </Cajon>
  );
}
