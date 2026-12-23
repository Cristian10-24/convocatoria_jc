"use client";
// Panel lateral de una fase: agregarla, editarla o, si ya empezó, ampliar su cierre. Revisa lo mismo que el servidor.
import { CalendarPlus, LoaderCircle, Lock, Plus, Save, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { alCorrer, diaCorto, erroresFase, esPropia, estadoFase, llevaDos, NOMBRE_TIPO, PASA_TIPO, rango, sePuedeAmpliar, TIPOS_FASE, tipoDe, yaEmpezo, type AccionFase, type ErroresFase, type Fase, type TipoFase } from "@/shared/config/fases";
import Cajon from "@/shared/ui/panel/Cajon";

/** Todavía no existe: su identificador lo asigna el servidor. */
export const FASE_NUEVA: Fase = { id: "nueva", nombre: "", tipo: "preguntas", pasa: PASA_TIPO.preguntas, activa: true };

type Props = { inicial: Fase; fases: Fase[]; ahora: number; ocupado: boolean; error: string; erroresServidor: ErroresFase; alGuardar: (a: AccionFase) => void; alCerrar: () => void };

export default function EditorFase({ inicial, fases, ahora, ocupado, error, erroresServidor, alGuardar, alCerrar }: Props) {
  const id = useId();
  const [f, setF] = useState(inicial);
  const [tras, setTras] = useState(fases.at(-1)?.id ?? "");
  const [correr, setCorrer] = useState(true);
  const [propios, setPropios] = useState<ErroresFase | null>(null);
  const nueva = inicial.id === FASE_NUEVA.id, empezo = !nueva && yaEmpezo(inicial, ahora), amplia = empezo && sePuedeAmpliar(fases, inicial.id, ahora), propia = esPropia(inicial.id);
  const errores = propios ?? erroresServidor;
  const pon = (x: Partial<Fase>) => { setF({ ...f, ...x }); setPropios({}); };
  const corridas = amplia && f.fin ? alCorrer(fases, inicial.id, f.fin, ahora) : [];
  const ultimaEmpezada = fases.findLastIndex((x) => yaEmpezo(x, ahora));

  function guardar() {
    if (amplia) return alGuardar({ accion: "ampliar", id: inicial.id, fin: f.fin ?? "", correr });
    const e = erroresFase(f, fases, ahora);
    setPropios(e);
    if (Object.keys(e).length) return;
    setPropios(null);
    if (nueva) { const { nombre, tipo, ambas, inicio, fin, pasa } = f; alGuardar({ accion: "agregar", tras, fase: { nombre, tipo, ambas, inicio, fin, pasa, activa: true } }); }
    else alGuardar({ accion: "editar", fase: f });
  }
  const falla = (campo: keyof ErroresFase) => (errores[campo] ? <span className="err" id={`${id}-${campo}`} role="alert">{errores[campo]}</span> : null);
  const marca = (campo: keyof ErroresFase) => (errores[campo] ? { "aria-invalid": true, "aria-describedby": `${id}-${campo}` } : {});
  const icono = amplia ? <CalendarPlus /> : nueva ? <Plus /> : <Save />;
  const boton = amplia ? "Ampliar fecha" : nueva ? "Agregar fase" : "Guardar cambios";

  return (
    <Cajon abierto alCerrar={alCerrar} titulo={<h2>{nueva ? "Agregar fase" : empezo ? inicial.nombre : "Editar fase"}</h2>} etiquetaCerrar="Cerrar sin guardar"
      pie={<>
        <button type="button" className="btn btn-borde" onClick={alCerrar}>{empezo && !amplia ? "Cerrar" : "Cancelar"}</button>
        {empezo && !amplia ? null : <button type="button" className="btn btn-primario" disabled={ocupado} onClick={guardar}>{ocupado ? <LoaderCircle className="giro" /> : icono}{boton}</button>}
      </>}>
      {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      {empezo ? (
        <>
          <div className="fs-nota"><Lock /><div><b>{estadoFase(inicial, ahora) === "en_curso" ? "Esta fase ya empezó" : "Esta fase ya terminó"}</b>
            <p>Empezó el {diaCorto(inicial.inicio!)}. {amplia ? "Puedes ampliar la fecha de cierre. Lo demás no cambia, para que todas las personas pasen con las mismas reglas." : "No se puede editar, mover ni desactivar, porque la fase siguiente ya comenzó."}</p></div></div>
          <dl className="fs-datos">
            <div><dt>Tipo</dt><dd>{tipoDe(inicial)}</dd></div>
            <div><dt>Fechas</dt><dd>{rango(inicial)}</dd></div>
            <div><dt>Qué se necesita para pasar</dt><dd>{inicial.pasa}</dd></div>
          </dl>
          {amplia ? (
            <label className="campo"><span className="lbl">Nueva fecha de cierre</span>
              <input type="date" className="input input-sm" value={f.fin ?? ""} {...marca("fin")} onChange={(e) => pon({ fin: e.target.value || undefined })} />{falla("fin")}
              <span className="ayuda">Hoy cierra el {diaCorto(inicial.fin!)}, a las 11:59 p. m., hora de Bogotá.</span></label>
          ) : null}
          {corridas.length ? (
            <div className="fs-correr">
              <label className="fs-check"><input type="checkbox" checked={correr} onChange={(e) => setCorrer(e.target.checked)} /><span><b>Mover también las fases siguientes</b><br />Se corren los mismos días, para que no se crucen.</span></label>
              {correr ? (
                <ul>{corridas.map((c) => (
                  <li key={c.id}><b>{c.nombre}</b><s><span className="solo-lector">Antes: </span>{rango(fases.find((x) => x.id === c.id)!)}</s><span><span className="solo-lector">Ahora: </span>{rango(c)}</span></li>
                ))}</ul>
              ) : <div className="d-alerta" role="status"><TriangleAlert /><span>La fase siguiente empezará antes de que termine esta.</span></div>}
            </div>
          ) : null}
        </>
      ) : (
        <>
          <label className="campo"><span className="lbl">Nombre</span><input className="input input-sm" maxLength={80} value={f.nombre} {...marca("nombre")} onChange={(e) => pon({ nombre: e.target.value })} />{falla("nombre")}</label>
          <div className="fs-tipo">
            <label className="campo"><span className="lbl">Tipo</span>
              <select className="input input-sm" value={f.tipo} disabled={propia} aria-describedby={propia ? `${id}-tipo` : undefined}
                onChange={(e) => { const tipo = e.target.value as TipoFase; pon({ tipo, ambas: llevaDos(tipo) && f.ambas, ...(Object.values(PASA_TIPO).includes(f.pasa) ? { pasa: PASA_TIPO[tipo] } : {}) }); }}>
                {TIPOS_FASE.map((t) => <option key={t} value={t}>{propia && t === f.tipo ? tipoDe(f) : NOMBRE_TIPO[t]}</option>)}</select></label>
            {propia ? <p className="ayuda" id={`${id}-tipo`}>Esta fase tiene su propia pantalla en Selección: el tipo no cambia y siempre está activa.</p>
              : llevaDos(f.tipo) ? (
                <label className="fs-check"><input type="checkbox" checked={Boolean(f.ambas)} onChange={(e) => pon({ ambas: e.target.checked })} />
                  <span>{f.tipo === "prueba" ? "Incluye también preguntas" : "Incluye también una prueba externa"}. Para pasar hay que completar las dos.</span></label>
              ) : null}
          </div>
          {nueva ? (
            <label className="campo"><span className="lbl">Ubicación en el orden</span>
              <select className="input input-sm" value={tras} onChange={(e) => setTras(e.target.value)}>
                {ultimaEmpezada < 0 ? <option value="">Al inicio, después de Inscripción</option> : null}
                {fases.map((x, i) => (i >= ultimaEmpezada ? <option key={x.id} value={x.id}>Después de {x.nombre}</option> : null))}</select></label>
          ) : null}
          <div className="fs-fechas">
            <label className="campo"><span className="lbl">Empieza</span><input type="date" className="input input-sm" value={f.inicio ?? ""} {...marca("inicio")} onChange={(e) => pon({ inicio: e.target.value || undefined })} />{falla("inicio")}</label>
            <label className="campo"><span className="lbl">Termina</span><input type="date" className="input input-sm" value={f.fin ?? ""} {...marca("fin")} onChange={(e) => pon({ fin: e.target.value || undefined })} />{falla("fin")}</label>
            <p className="ayuda">Hora de Bogotá. El último día termina a las 11:59 p. m.</p>
          </div>
          <label className="campo"><span className="lbl">Qué se necesita para pasar</span>
            <textarea className="input fs-texto" rows={3} maxLength={300} value={f.pasa} {...marca("pasa")} onChange={(e) => pon({ pasa: e.target.value })} />{falla("pasa")}
            <span className="ayuda">Es la guía para el equipo. Los criterios, pesos y cupos se definen en Selección.</span></label>
        </>
      )}
    </Cajon>
  );
}
