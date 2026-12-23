"use client";
// Lo que cambia al publicar, con el antes y el después, y a quién le toca. Desde aquí también se descarta el borrador.
import { ListChecks, LoaderCircle, Send, TriangleAlert, Users } from "lucide-react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import type { TipoDiferencia } from "../../../formulario/diferencias";
import type { VistaFormulario } from "../../../formulario/service";

const COLOR: Record<TipoDiferencia, string> = { Nueva: "c-si", Modificada: "c-info", "Visible otra vez": "c-info", Orden: "c-info", Oculta: "c-no", Eliminada: "c-mal" };
const unir = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}`);
type Props = { vista: VistaFormulario; ocupado: boolean; error: string; alPublicar: () => void; alDescartar: () => void; alCerrar: () => void };

export default function Publicar({ vista, ocupado, error, alPublicar, alDescartar, alCerrar }: Props) {
  const { diferencias, abiertos, uso } = vista, n = diferencias.length;
  const tocados = abiertos.filter((a) => diferencias.some((d) => d.paises.includes(a.pais))), medias = tocados.reduce((t, a) => t + a.medias, 0);
  return (
    <Cajon abierto alCerrar={alCerrar} titulo={<h2>Publicar cambios</h2>} etiquetaCerrar="Cerrar sin publicar"
      pie={<>
        <button type="button" className="btn btn-texto fm-descartar" disabled={ocupado} onClick={alDescartar}>Descartar</button>
        <button type="button" className="btn btn-primario" disabled={ocupado || !n} onClick={alPublicar}>{ocupado ? <LoaderCircle className="giro" /> : <Send />}{ocupado ? "Publicando…" : `Publicar ${n} ${n === 1 ? "cambio" : "cambios"}`}</button>
      </>}>
      {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      {tocados.length ? (
        <div className="d-alerta fm-aviso"><TriangleAlert /><div><b>{unir(tocados.map((a) => NOMBRE_PAIS[a.pais]))} {tocados.length === 1 ? "está" : "están"} recibiendo inscripciones</b><br />
          {tocados.length === 1 ? "Verá" : "Verán"} los cambios en menos de un minuto. {medias ? `${medias.toLocaleString("es")} ${medias === 1 ? "persona tiene el formulario a medias: conserva lo que ya respondió" : "personas tienen el formulario a medias: conservan lo que ya respondieron"}. ` : ""}Quien lo tenga abierto en ese momento puede terminar con las preguntas que está viendo. Los demás países verán los cambios cuando abran.</div></div>
      ) : <p className="fm-parrafo">{abiertos.length ? `${unir(abiertos.map((a) => NOMBRE_PAIS[a.pais]))} no verá ninguno de estos cambios. En los demás países se verán cuando abran.` : "Ningún país de esta convocatoria está recibiendo inscripciones. Los cambios se verán cuando abran."}</p>}
      {diferencias.map((d) => {
        const sin = d.tipo === "Nueva" ? tocados.filter((a) => a.inscritos && d.paises.includes(a.pais)) : [], criterios = d.tipo === "Modificada" ? uso.criterios[d.id] ?? [] : [];
        return (
          <section key={d.id} className="fm-dif">
            <div className="fm-dif-cab"><span className={`chip mini ${COLOR[d.tipo]}`}>{d.tipo}</span>{d.tipo === "Orden" ? null : <span className="ayuda">{d.paso}</span>}</div>
            <h3>{d.texto}</h3>
            <dl>{d.filas.map((f) => <div key={f.nombre}><dt>{f.nombre}</dt>{f.antes ? <dd className="fm-antes"><span className="solo-lector">Antes: </span>{f.antes}</dd> : null}<dd>{f.antes ? <span className="solo-lector">Ahora: </span> : null}{f.ahora}</dd></div>)}</dl>
            {criterios.length ? <p className="fm-dif-nota"><ListChecks />Se usa en la fase 1: {criterios.join(", ")}.</p> : null}
            {sin.length ? <p className="fm-dif-nota"><Users />{sin.map((a) => `${a.inscritos.toLocaleString("es")} ${a.inscritos === 1 ? "inscrito" : "inscritos"} de ${NOMBRE_PAIS[a.pais]}`).join(", ")} {sin.length === 1 && sin[0]!.inscritos === 1 ? "quedará" : "quedarán"} sin esta respuesta.</p> : null}
          </section>
        );
      })}
    </Cajon>
  );
}
