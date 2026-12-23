// Pestaña «Datos» de la ficha: lo que respondió en el formulario, de dónde llegó, sus autorizaciones y, para
// Administración, los datos corregidos. Sin permiso, los sensibles salen como reservados.
import { Lock } from "lucide-react";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_EDITABLE, type CampoEditable } from "../../config/editables";
import type { Formularios } from "../../formulario/versiones";
import { filasConsentimiento, seccionesDetalle, type EstadoConsentimiento, type FilaDetalle } from "../../panel/presentacion";
import type { Inscripcion } from "../../repository";
import "./inscritos.css";

const ESTADO: Record<EstadoConsentimiento, { texto: string; clase: string }> = {
  acepto: { texto: "Aceptó", clase: "chip mini c-si" },
  no_acepto: { texto: "No aceptó", clase: "chip mini c-mal" },
  no_aplica: { texto: "No aplica (mayor de edad)", clase: "chip mini c-no" },
  no_pedido: { texto: "No se pedía (formulario anterior)", clase: "chip mini c-no" },
};
const ORIGEN: [keyof Inscripcion["origen"], string][] = [
  ["utm_source", "Origen del enlace (utm_source)"], ["utm_medium", "Medio (utm_medium)"], ["utm_campaign", "Campaña (utm_campaign)"], ["origen", "Página de origen"], ["ubicacion", "Botón o enlace"],
];

export default function DatosInscrito({ doc, verSensibles, verCambios, formularios }: { doc: Inscripcion; verSensibles: boolean; verCambios: boolean; formularios: Formularios }) {
  const cuando = (en: Date) => fechaHora(aLocal(en.getTime(), doc.pais));
  const registro: FilaDetalle[] = [
    { etiqueta: "Inscripción", valor: cuando(doc.creadoEn) },
    ...ORIGEN.flatMap(([k, etiqueta]) => (doc.origen?.[k] ? [{ etiqueta, valor: String(doc.origen[k]) }] : [])),
  ];
  // Los datos del acudiente tienen su propia tarjeta, encima de las pestañas.
  const secciones = [...seccionesDetalle(doc, verSensibles, formularios).filter((s) => s.id !== "acudiente"), { id: "registro", titulo: "Registro", filas: registro }];
  const cambios = verCambios ? [...(doc.cambios ?? [])].reverse() : [];
  return (
    <>
      <div className="d-grupos">
        {secciones.map((s) => (
          <section key={s.id}>
            <h3>{s.titulo}</h3>
            <dl>
              {s.filas.map((f) => <div key={f.etiqueta}><dt>{f.etiqueta}</dt><dd className={f.reservado ? "reservado" : undefined}>{f.reservado ? <Lock /> : null}{f.valor}</dd></div>)}
            </dl>
          </section>
        ))}
      </div>
      <section aria-labelledby="d-autoriza">
        <h3 id="d-autoriza" className="d-titulo">Autorizaciones</h3>
        <table className="tbl tb d-tabla">
          <thead><tr><th scope="col">Autorización</th><th scope="col">Respuesta</th><th scope="col">Versión del texto</th><th scope="col">Fecha</th></tr></thead>
          <tbody>
            {filasConsentimiento(doc).map((c) => (
              <tr key={c.clave}>
                <td>{c.etiqueta}</td>
                <td><span className={ESTADO[c.estado].clase}>{ESTADO[c.estado].texto}</span></td>
                <td>{c.version ? <><span className="tb-et">Versión: </span>{c.version}</> : "—"}</td>
                <td>{c.version && c.fecha ? cuando(c.fecha) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {cambios.length ? (
        <section aria-labelledby="d-cambios">
          <h3 id="d-cambios" className="d-titulo">Datos corregidos</h3>
          <table className="tbl tb d-tabla">
            <thead><tr><th scope="col">Dato</th><th scope="col">Antes decía</th><th scope="col">Quién</th><th scope="col">Fecha</th></tr></thead>
            <tbody>
              {cambios.map((c, i) => (
                <tr key={i}>
                  <td><b>{NOMBRE_EDITABLE[c.campo as CampoEditable] ?? c.campo}</b></td>
                  <td><span className="tb-et">Antes decía: </span>{c.antes || "Vacío"}</td>
                  <td><span className="tb-et">Por </span>{c.por}</td>
                  <td>{cuando(c.en)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </>
  );
}
