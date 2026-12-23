// Detalle de una inscripción. Quien no es admin ve los datos
// sensibles como "reservado" (decisión F14). Al final, los consentimientos: qué aceptó, versión del texto y fecha.
import { ArrowLeft, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { TEXTOS_PANEL as T, ZONAS } from "../../config/panel";
import { viveEnSede } from "../../panel/consultas";
import { filasConsentimiento, nombreCompleto, seccionesDetalle, type EstadoConsentimiento } from "../../panel/presentacion";
import type { EstadoCorreo, RegistroCorreo } from "../../correo/repository";
import type { Formularios } from "../../formulario/versiones";
import type { Inscripcion } from "../../repository";
import ReenviarCorreo from "./ReenviarCorreo";
import "./tablero.css";
import "./inscritos.css";

const ESTADO: Record<EstadoConsentimiento, { texto: string; clase: string }> = {
  acepto: { texto: "Aceptó", clase: "chip mini c-si" },
  no_acepto: { texto: "No aceptó", clase: "chip mini c-mal" },
  no_aplica: { texto: "No aplica (mayor de edad)", clase: "chip mini c-no" },
  no_pedido: { texto: "No se pedía (formulario anterior)", clase: "chip mini c-no" },
};

const ESTADO_CORREO: Record<EstadoCorreo, { texto: string; clase: string }> = {
  enviado: { texto: "Enviado", clase: "chip mini c-si" },
  pendiente: { texto: "Pendiente", clase: "chip mini c-info" },
  enviando: { texto: "Enviando", clase: "chip mini c-info" },
  fallido: { texto: "Fallido", clase: "chip mini c-mal" },
};
const TIPO_CORREO: Record<RegistroCorreo["tipo"], string> = { confirmacion: "Confirmación a la persona", confirmacion_adulto: "Confirmación al adulto responsable" };

// Datos de origen que se muestran, con su nombre en el panel.
const ORIGEN: [keyof Inscripcion["origen"], string][] = [
  ["utm_source", "utm_source"], ["utm_medium", "utm_medium"], ["utm_campaign", "utm_campaign"], ["origen", "Página de origen"], ["ubicacion", "Botón o enlace"],
];

type Props = { doc: Inscripcion; verSensibles: boolean; correos: RegistroCorreo[]; puedeReenviar: boolean; repetida: boolean; formularios: Formularios };

export default function DetalleInscrito({ doc, verSensibles, correos, puedeReenviar, repetida, formularios }: Props) {
  const secciones = seccionesDetalle(doc, verSensibles, formularios);
  const zona = ZONAS[doc.pais].iana;
  const fecha = new Intl.DateTimeFormat("es", { dateStyle: "long", timeStyle: "short", timeZone: zona });
  const fechaHora = new Intl.DateTimeFormat("es", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: zona });
  const enSede = viveEnSede(doc);
  const origen = ORIGEN.map(([k, etiqueta]) => [etiqueta, doc.origen?.[k]] as const).filter(([, v]) => v);
  const consentimientos = filasConsentimiento(doc);
  const n = doc.alertas.length;

  return (
    <>
      <Link className="d-volver" href="/admin/inscritos">
        <ArrowLeft />
        {T.volver}
      </Link>
      <div className="t-cab">
        <div>
          <h1>{nombreCompleto(doc)}</h1>
          <p>
            {doc.radicado} · {NOMBRE_PAIS[doc.pais]} · inscripción del {fecha.format(doc.creadoEn)} (hora de {NOMBRE_PAIS[doc.pais]})
          </p>
        </div>
        <span className="d-chips">
          {repetida ? <Link className="chip c-alerta" href={`/admin/duplicados/${doc._id.toHexString()}`} title="Ver con cuál se repite">Repetida</Link> : null}
          {n ? <span className="chip c-alerta">{n === 1 ? "1 alerta" : `${n} alertas`}</span> : null}
          <span className={enSede ? "chip t-sede" : "chip t-otra"}>{enSede ? "Vive en ciudad sede" : "Vive en otra ciudad"}</span>
          {doc.acudiente ? <span className="chip c-info">Menor de edad</span> : null}
        </span>
      </div>

      {n ? (
        <div className="d-alerta" role="note">
          <TriangleAlert />
          <div>
            <b>{n === 1 ? "Alerta:" : "Alertas:"}</b>
            <ul>
              {doc.alertas.map((a) => <li key={a.codigo}>{a.motivo}</li>)}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="d-rejilla">
        {secciones.map((sec) => (
          <section key={sec.titulo} className="caja t-caja">
            <h2 className="h-caja">{sec.titulo}</h2>
            <dl className="d-datos">
              {sec.filas.map((f) => (
                <div key={f.etiqueta} className="fila-res">
                  <dt>{f.etiqueta}</dt>
                  <dd className={f.reservado ? "reservado" : undefined}>{f.valor}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {origen.length ? (
          <section className="caja t-caja">
            <h2 className="h-caja">Registro</h2>
            <dl className="d-datos">
              {origen.map(([k, v]) => (
                <div key={k} className="fila-res">
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
      </div>

      <section className="caja t-caja" aria-labelledby="t-consent">
        <div className="d-consent-cab">
          <h2 id="t-consent" className="h-caja">Consentimientos</h2>
          <small>Registro inalterable: qué aceptó, versión del texto y fecha</small>
        </div>
        <div className="tbl-marco" tabIndex={0} role="region" aria-labelledby="t-consent">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Autorización</th>
                <th scope="col">Respuesta</th>
                <th scope="col">Versión</th>
                <th scope="col">Fecha y hora</th>
              </tr>
            </thead>
            <tbody>
              {consentimientos.map((c) => (
                <tr key={c.clave}>
                  <td>{c.etiqueta}</td>
                  <td><span className={ESTADO[c.estado].clase}>{ESTADO[c.estado].texto}</span></td>
                  <td>{c.version ?? "—"}</td>
                  <td className="i-num">{c.fecha ? fechaHora.format(c.fecha) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="caja t-caja" aria-labelledby="t-correo">
        <div className="d-consent-cab">
          <h2 id="t-correo" className="h-caja">Correo de confirmación</h2>
          <small>Se envía después de inscribirse, por Amazon SES</small>
        </div>
        {correos.length ? (
          <div className="tbl-marco" tabIndex={0} role="region" aria-labelledby="t-correo">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">Correo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Intentos</th>
                  <th scope="col">Último cambio</th>
                  <th scope="col">Último error</th>
                </tr>
              </thead>
              <tbody>
                {correos.map((c) => (
                  <tr key={c.tipo}>
                    <td>{TIPO_CORREO[c.tipo]}</td>
                    <td><span className={ESTADO_CORREO[c.estado].clase}>{ESTADO_CORREO[c.estado].texto}</span></td>
                    <td className="i-num">{c.intentos}</td>
                    <td className="i-num">{fechaHora.format(c.enviadoEn ?? c.actualizadoEn)}</td>
                    <td>{c.estado === "enviado" ? "—" : (c.ultimoError ?? "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="t-vacio">Sin registro de correo (inscripción anterior al envío de confirmaciones).</p>
        )}
        {puedeReenviar ? <ReenviarCorreo id={doc._id.toHexString()} /> : null}
      </section>
    </>
  );
}
