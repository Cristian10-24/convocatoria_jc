// Compara las inscripciones de un grupo y resalta los datos que se repiten. Los botones para decidir están en
// DecidirDuplicado. De las inscripciones de otro país solo llega que existen y qué coincide.
import { ArrowLeft, ChevronRight, Equal, Eye } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import { MOTIVO, SOLO_LECTURA } from "../../config/duplicados";
import type { Motivo } from "../../panel/filtrosDuplicados";
import type { GrupoVista, RegistroVista } from "../../panel/revision";
import DecidirDuplicado from "./DecidirDuplicado";
import { fechaHoraDe, soloDia } from "./fechasDuplicados";
import "./inscritos.css";
import "./duplicados.css";

function Dato({ r, motivo, etiqueta, valor, detalle, entero }: { r: RegistroVista; motivo: Motivo; etiqueta: string; valor: string; detalle?: string; entero?: boolean }) {
  const igual = r.coincide.includes(motivo);
  // Un correo largo se parte antes de la arroba.
  const partes = motivo === "correo" ? valor.split("@") : [];
  return (
    <td className={motivo === "correo" ? "du-correo" : undefined}>
      <span className="tb-et">{etiqueta}: </span>
      <span className={`du-dato${igual ? " igual" : ""}${entero ? " entero" : ""}`}>{igual ? <><Equal /><span className="solo-lector">Coincide: </span></> : null}{partes[1] ? <span>{partes[0]}<wbr />@{partes[1]}</span> : valor}</span>
      {detalle ? <span className="sub-celda">{detalle}</span> : null}
    </td>
  );
}

const cuantas = (n: number, total: number) => (n === total ? (n === 2 ? "En las dos" : `En las ${n}`) : `En ${n} de ${total}`);

type Props = { grupo: GrupoVista; query: string; puedeDecidir: boolean };

export default function CompararDuplicados({ grupo, query, puedeDecidir }: Props) {
  const { registros } = grupo;
  const volver: ReactNode = <Link className="d-volver" href={`/admin/duplicados${query}`}><ArrowLeft />Volver a Posibles duplicados</Link>;
  return (
    <>
      <DecidirDuplicado key={grupo.id} grupo={grupo} volver={volver} puedeDecidir={puedeDecidir} siguiente={grupo.siguiente ? `/admin/duplicados/${grupo.siguiente}${query}` : undefined} />
      {puedeDecidir ? null : <div className="du-lee"><Eye /><span>{SOLO_LECTURA}</span></div>}

      <section className="caja tb-caja" aria-labelledby="t-coincide">
        <h2 id="t-coincide" className="h-caja du-titulo">Qué coincide</h2>
        <ul className="du-motivos">
          {grupo.motivos.map((m) => (
            <li key={m.id}><div><b>{MOTIVO[m.id].nombre}</b><span className="sub-celda">{MOTIVO[m.id].ayuda}</span></div><span className="du-cuantas">{cuantas(m.cantidad, registros.length)}</span></li>
          ))}
        </ul>
      </section>

      <section className="caja tb-caja" aria-labelledby="t-inscripciones">
        <div className="tb-cab">
          <h2 id="t-inscripciones" className="h-caja">Inscripciones</h2>
          <span className="du-leyenda"><span className="du-dato igual"><Equal /></span>Dato que se repite</span>
        </div>
        <div className="tbl-marco" tabIndex={0} role="region" aria-labelledby="t-inscripciones">
          <table className="tbl tb du-tabla">
            <thead>
              <tr>
                <th scope="col">Persona</th><th scope="col">Documento</th><th scope="col">Nacimiento</th><th scope="col">Correo</th>
                <th scope="col">WhatsApp</th><th scope="col">Inscripción</th><th scope="col"><span className="solo-lector">Abrir</span></th>
              </tr>
            </thead>
            <tbody>
              {registros.map((r, i) => (
                <tr key={r.reservada ? `r${i}` : r.id}>
                  <td className="tb-pri">
                    <span className="du-persona"><Bandera pais={r.pais} /><span>
                      <b>{r.reservada ? "Inscripción de otro país" : r.nombre}</b>
                      <span className="sub-celda">{r.reservada ? "No tienes acceso a sus datos" : r.radicado}</span>
                      {r.marca === "conserva" ? <span className="chip mini c-si">Se conserva</span> : r.marca ? <span className="chip mini c-alerta">Repetida</span> : null}
                    </span></span>
                  </td>
                  <Dato r={r} motivo="documento" etiqueta="Documento" valor={r.reservada ? "Reservado" : r.documento} detalle={r.reservada ? undefined : r.tipoDocumento} entero />
                  <Dato r={r} motivo="nombre" etiqueta="Nacimiento" valor={r.reservada ? "Reservado" : soloDia(r.fechaNacimiento)} entero />
                  <Dato r={r} motivo="correo" etiqueta="Correo" valor={r.reservada ? "Reservado" : r.correo} />
                  <Dato r={r} motivo="whatsapp" etiqueta="WhatsApp" valor={r.reservada ? "Reservado" : r.whatsapp} entero />
                  <td><span className="tb-et">Inscripción: </span>{fechaHoraDe(r.creadoEn, r.pais)}<span className="sub-celda">{NOMBRE_PAIS[r.pais]}</span></td>
                  <td className="tb-fin">
                    {r.reservada ? null : <Link className="btn-ico" href={`/admin/inscritos/${r.id}`} aria-label={`Abrir la inscripción de ${r.nombre}`} title="Abrir" prefetch={false}><ChevronRight /></Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
