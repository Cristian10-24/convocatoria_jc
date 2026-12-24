"use client";
// El correo tal como sale, con datos inventados. Va en un marco aislado: nada de lo escrito se ejecuta en el panel.
import { useDeferredValue, useMemo, useState } from "react";
import { armarCorreo, EJEMPLO, EXTRAS_EJEMPLO } from "@/shared/correos/armar";
import { partes, type Clave, type Texto } from "@/shared/correos/plantillas";

export default function VistaPrevia({ clave, texto, fecha }: { clave: Clave; texto: Texto; fecha: string | null }) {
  const [celular, setCelular] = useState(false), t = useDeferredValue(texto);
  const c = useMemo(() => armarCorreo(clave, t, { ...EJEMPLO, ...(fecha ? { "fecha límite": fecha } : {}) }, { ...EXTRAS_EJEMPLO(clave, "#"), para: "" }, ""), [clave, t, fecha]);
  return (
    <section className="co-vista" aria-label="Vista previa del correo">
      <div className="co-vista-cab"><h3>Así llega</h3>
        <div className="p-pestanas" role="group" aria-label="Tamaño de la vista previa">
          <button type="button" aria-pressed={!celular} onClick={() => setCelular(false)}>Computador</button><button type="button" aria-pressed={celular} onClick={() => setCelular(true)}>Celular</button></div></div>
      <div className="co-fondo"><div className={celular ? "co-hoja co-angosta" : "co-hoja"}>
        <div>De: Jóvenes creaTIvos<br />Para: {partes(clave).grupo === "acu" ? `${EJEMPLO.acudiente} (acudiente)` : EJEMPLO.nombre}<b>{c.asunto || "Sin asunto"}</b></div>
        <iframe title="Vista previa del correo, con datos de ejemplo" srcDoc={c.html} sandbox="" tabIndex={-1} /></div></div>
      <p className="ayuda">Vista con datos de ejemplo.</p>
    </section>
  );
}
