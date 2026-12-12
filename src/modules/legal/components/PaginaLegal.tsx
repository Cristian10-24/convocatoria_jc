// /privacidad con el diseño 2027: índice a la izquierda y el documento a la derecha. El formulario muestra este mismo
// documento en un panel (main.lg-doc, sin lo marcado con data-solo-pagina) para no salir de la inscripción. Muestra la política oficial de la
// Fundación ROFÉ (DE-010-D v1), una sola para los 4 países, con el enlace al PDF oficial bien visible y un resumen
// en lenguaje sencillo arriba. Componente de servidor: la página sale estática.
import Link from "next/link";
import { LEY_DATOS, POLITICA_OFICIAL, RESPONSABLE } from "@/shared/config/legal";
import { CONTACTO } from "@/shared/config/sitio";
import Icono from "@/shared/ui/Icono";
import BotonPreferencias from "@/shared/medicion/BotonPreferencias";
import { BORRADORES, COOKIES, POLITICA } from "../content/documentos";
import VolverLegal from "./VolverLegal";

const fecha = (iso: string) => new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function PaginaLegal({ vigente }: { vigente: string }) {
  const doc = POLITICA;
  return (
    <div className="jc lg">
      <header className="lg-cab">
        <div className="wrap lg-ancho lg-cab-in">
          <Link href="/" className="foco" style={{ display: "block" }} aria-label="Volver a la convocatoria"><img src="/logo-jc-redondo.webp" alt="Jóvenes creaTIvos" width={50} height={44} style={{ display: "block", height: 44, width: "auto" }} /></Link>
          <VolverLegal className="btn btn-ter btn-sm" />
        </div>
      </header>
      <div className="wrap lg-ancho lg-cuerpo">
        <aside className="lg-lado" aria-label="Contenido del documento">
          <nav className="lg-toc" aria-label="Contenido">
            <a href="#resumen">En pocas palabras</a>
            {doc.secciones.map((s) => <a key={s.id} href={`#${s.id}`}>{s.titulo}</a>)}
            <a href={`#${COOKIES.id}`}>{COOKIES.titulo}</a>
            <a href={`#${BORRADORES.id}`}>{BORRADORES.titulo}</a>
          </nav>
        </aside>
        <main className="lg-doc">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h1 className="lg-titulo">{doc.titulo}</h1>
            <div className="lg-meta">
              <span>{RESPONSABLE.nombre}</span>
              <span>Documento {POLITICA_OFICIAL.codigo} · versión {POLITICA_OFICIAL.version}</span>
              <span>Vigente desde el {fecha(vigente)}</span>
              <span>{LEY_DATOS.col.ley}</span>
            </div>
            <a className="lg-oficial" href={POLITICA_OFICIAL.url} target="_blank" rel="noopener">
              <Icono nombre="documento" />
              <span>{POLITICA_OFICIAL.texto}<span className="solo-lector"> (se abre en una pestaña nueva)</span></span>
            </a>
          </div>
          <section id="resumen" className="lg-sec lg-resumen" aria-labelledby="t-resumen">
            <h2 id="t-resumen">En pocas palabras</h2>
            <ul>{doc.resumen.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="lg-resumen-nota">Este resumen no reemplaza la política: el texto completo está abajo y en el documento oficial (PDF).</p>
          </section>
          {doc.secciones.map((s) => (
            <section key={s.id} id={s.id} className="lg-sec">
              <h2>{s.titulo}</h2>
              {s.parrafos?.map((p) => <p key={p}>{p}</p>)}
              {/* Listas con letras propias (a., b., …) como en el documento: sin viñeta. */}
              {s.lista ? <ul className={s.lista.every((p) => /^[a-z]\. /.test(p)) ? "lg-lista lg-letras" : "lg-lista"}>{s.lista.map((p) => <li key={p}>{p}</li>)}</ul> : null}
              {s.cierre?.map((p) => <p key={p}>{p}</p>)}
            </section>
          ))}
          <section id={COOKIES.id} className="lg-sec" aria-labelledby="t-cookies">
            <h2 id="t-cookies">{COOKIES.titulo}</h2>
            {COOKIES.intro.map((p) => <p key={p}>{p}</p>)}
            {COOKIES.categorias.map((c) => (
              <div key={c.id} className="lg-cookies">
                <h3>{c.titulo} <span className="lg-estado">· {c.estado}</span></h3>
                <p>{c.texto}</p>
                <div className="lg-tabla" role="region" aria-label={`Cookies de ${c.titulo}`} tabIndex={0}>
                  <table>
                    <thead><tr><th scope="col">Cookie o almacenamiento</th><th scope="col">De quién</th><th scope="col">Para qué</th><th scope="col">Cuánto dura</th></tr></thead>
                    <tbody>{c.cookies.map((k) => <tr key={k.nombre}><td>{k.nombre}</td><td>{k.de}</td><td>{k.para}</td><td>{k.dura}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
            ))}
            <h3>Cómo cambiar tu elección</h3>
            {COOKIES.cambiar.map((p) => <p key={p}>{p}</p>)}
            <div data-solo-pagina=""><BotonPreferencias className="btn btn-sec" /></div>
          </section>
          <section id={BORRADORES.id} className="lg-sec" aria-labelledby="t-borradores">
            <h2 id="t-borradores">{BORRADORES.titulo}</h2>
            {BORRADORES.parrafos.map((p) => <p key={p}>{p}</p>)}
            <ul className="lg-lista">{BORRADORES.lista.map((p) => <li key={p}>{p}</li>)}</ul>
            {BORRADORES.cierre.map((p) => <p key={p}>{p}</p>)}
          </section>
          <div className="lg-pie">
            <span style={{ flex: "1 1 280px", fontSize: 16, lineHeight: 1.5 }}>
              Consultas y reclamos sobre tus datos personales: <a href={`mailto:${RESPONSABLE.correo}`}>{RESPONSABLE.correo}</a>. Dudas sobre el programa o tu inscripción: <a href={`mailto:${CONTACTO.correo}`}>{CONTACTO.correo}</a>.
            </span>
            <VolverLegal className="btn btn-sec" />
          </div>
        </main>
      </div>
    </div>
  );
}
