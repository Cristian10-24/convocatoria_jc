"use client";
// Cómo se verá el borrador en un celular, por país y paso. Siempre en claro, como el sitio.
import { useState } from "react";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import type { IdPaso } from "../../../config/tipos";
import type { CampoPrevia, VistaFormulario } from "../../../formulario/service";
import { llevaOpciones, NOMBRE_PASO, ORDEN_PAISES, PASOS_FORM } from "../../../formulario/modelo";

const VISIBLES = 5;
function Campo({ c, vos }: { c: CampoPrevia; vos: boolean }) {
  const ver = c.opciones.length > VISIBLES + 1 ? c.opciones.slice(0, VISIBLES) : c.opciones, mas = c.opciones.length - ver.length;
  const dentro = c.tipo === "fecha" ? "dd/mm/aaaa" : c.limites ? `De ${c.limites.min} a ${c.limites.max}` : c.tipo === "numero" ? (vos ? "Escribí un número" : "Escribe un número") : "";
  return (
    <div className="fm-previa-campo">
      {c.condicion ? <span className="fm-previa-cond">{c.condicion}</span> : null}
      <b>{c.texto}{c.opcional ? <span> (opcional)</span> : null}</b>
      {c.ayuda ? <small>{c.ayuda}</small> : null}
      {llevaOpciones(c.tipo) ? <ul>{ver.map((o) => <li key={o} className={c.tipo === "una" ? "una" : undefined}>{o}</li>)}</ul> : <div className="fm-previa-caja">{dentro}</div>}
      {mas ? <small>y {mas} opciones más</small> : null}
    </div>
  );
}

export default function VistaPrevia({ vista, paso, alCerrar }: { vista: VistaFormulario; paso: IdPaso; alCerrar: () => void }) {
  const [pais, setPais] = useState<PaisSlug>(vista.abiertos[0]?.pais ?? "col");
  const [ver, setVer] = useState(paso);
  const i = PASOS_FORM.indexOf(ver), actual = vista.previa[pais].find((p) => p.id === ver), vos = pais === "uy";
  return (
    <Cajon abierto alCerrar={alCerrar} titulo={<><h2>Vista previa</h2><p className="ayuda">Así se verá tu borrador en un celular.</p></>} etiquetaCerrar="Cerrar la vista previa">
      <div role="group" aria-label="País de la vista previa" className="p-pestanas">{ORDEN_PAISES.map((p) => <button key={p} type="button" aria-pressed={p === pais} onClick={() => setPais(p)}>{NOMBRE_PAIS[p]}</button>)}</div>
      <div className="p-previa fm-previa">
        <div className="p-previa-marca"><img src="/logo-jc-redondo.webp" alt="" width={32} height={28} /><span>Inscripción {vista.anio} · {NOMBRE_PAIS[pais]}</span></div>
        <div className="p-previa-cuerpo">
          <div className="fm-previa-cab"><small role="status">Paso {i + 1} de {PASOS_FORM.length}</small><div className="fm-previa-barra"><i style={{ width: `${((i + 1) / PASOS_FORM.length) * 100}%` }} /></div>
            <strong>{actual?.titulo ?? NOMBRE_PASO[ver]}</strong>{actual?.menores ? <small>Este paso solo lo ven los menores de edad.</small> : null}</div>
          {actual?.campos.length ? actual.campos.map((c) => <Campo key={c.id} c={c} vos={vos} />) : <p>En este país, este paso no tiene preguntas. La persona sigue al próximo.</p>}
          <div className="fm-previa-pie">
            {i ? <button type="button" className="fm-previa-volver" onClick={() => setVer(PASOS_FORM[i - 1]!)}>Volver</button> : null}
            {i < PASOS_FORM.length - 1 ? <button type="button" className="p-previa-boton" onClick={() => setVer(PASOS_FORM[i + 1]!)}>Continuar</button> : <span className="p-previa-boton">Revisar y enviar</span>}
          </div>
        </div>
      </div>
    </Cajon>
  );
}
