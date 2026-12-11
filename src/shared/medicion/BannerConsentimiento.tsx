"use client";

// Banner de cookies por categorías (Esenciales / Analítica / Publicidad), Consent Mode v2 en modo básico.
// - Barra no modal (no atrapa el foco) con tres botones del mismo tamaño y peso: «Aceptar todas», «Rechazar opcionales»
//   y «Configurar». En el formulario va arriba en el celular para no tapar «Siguiente».
// - La elección se guarda 6 meses en este navegador y se comunica a GTM: analítica → analytics_storage; publicidad →
//   ad_storage, ad_user_data y ad_personalization. Sin elegir, todo lo opcional queda denegado.
// - «Preferencias de cookies» (BotonPreferencias) lo vuelve a abrir en la vista de configuración.
import { useEffect, useId, useRef, useState } from "react";
import { CLAVE_CONSENTIMIENTO, EVENTO_PREFERENCIAS, medir, type Consentimiento } from "./eventos";
import { TEXTOS_CONSENTIMIENTO as T, txtC, type Trato } from "./textosConsentimiento";
import "./consentimiento.css";

type Ventana = Window & { __jcMedicion?: boolean; __jcPais?: string; __jcConsentimiento?: Consentimiento | null; gtag?: (...a: unknown[]) => void };
type Vista = "oculto" | "barra" | "configurar";

/** Guarda y aplica la elección. Exportado para las pruebas. */
export function aplicarConsentimiento(c: Consentimiento, w: Ventana = window as Ventana, ahora = Date.now()): void {
  const ad = c.publicidad ? "granted" : "denied";
  w.gtag?.("consent", "update", { analytics_storage: c.analitica ? "granted" : "denied", ad_storage: ad, ad_user_data: ad, ad_personalization: ad });
  w.__jcConsentimiento = c;
  try {
    localStorage.setItem(CLAVE_CONSENTIMIENTO, JSON.stringify({ a: c.analitica, p: c.publicidad, t: ahora }));
  } catch {
    /* navegador sin almacenamiento: se vuelve a preguntar en la próxima página */
  }
  const tipo = c.analitica && c.publicidad ? "todas" : !c.analitica && !c.publicidad ? "opcionales_rechazadas" : "personalizado";
  medir("consentimiento_actualizado", { consentimiento: tipo, analitica: c.analitica, publicidad: c.publicidad });
}

export default function BannerConsentimiento() {
  const [vista, setVista] = useState<Vista>("oculto");
  const [trato, setTrato] = useState<Trato>("tu");
  const [analitica, setAnalitica] = useState(false);
  const [publicidad, setPublicidad] = useState(false);
  const tituloConfig = useRef<HTMLHeadingElement>(null);
  const id = useId();

  useEffect(() => {
    const w = window as Ventana;
    if (!w.__jcMedicion) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la decisión guardada y el país solo existen en el navegador
    setTrato(w.__jcPais === "uy" ? "vos" : "tu");
    if (!w.__jcConsentimiento) setVista("barra");
    const abrir = () => {
      const actual = (window as Ventana).__jcConsentimiento;
      setAnalitica(!!actual?.analitica);
      setPublicidad(!!actual?.publicidad);
      setVista("configurar");
    };
    window.addEventListener(EVENTO_PREFERENCIAS, abrir);
    return () => window.removeEventListener(EVENTO_PREFERENCIAS, abrir);
  }, []);

  useEffect(() => {
    if (vista === "configurar") tituloConfig.current?.focus();
  }, [vista]);

  const decidir = (c: Consentimiento) => {
    aplicarConsentimiento(c);
    setVista("oculto");
  };

  if (vista === "oculto") return null;
  const botones = (
    <>
      <button type="button" onClick={() => decidir({ analitica: true, publicidad: true })}>{T.aceptarTodas}</button>
      <button type="button" onClick={() => decidir({ analitica: false, publicidad: false })}>{T.rechazar}</button>
    </>
  );

  return (
    <section className="jc-cookies" role="region" aria-label={T.titulo}>
      {vista === "barra" ? (
        <>
          <p>
            <strong>{T.titulo}.</strong> {txtC(T.cuerpo, trato)} <a href="/privacidad#cookies">{T.politica}</a>
          </p>
          <div className="jc-cookies-b">
            {botones}
            <button type="button" onClick={() => setVista("configurar")}>{T.configurar}</button>
          </div>
        </>
      ) : (
        <>
          <h2 ref={tituloConfig} tabIndex={-1}>{T.tituloConfigurar}</h2>
          <ul className="jc-cookies-cat">
            <li>
              <div><strong>{T.categorias.esenciales.nombre}</strong><span className="jc-cookies-fija">{T.categorias.esenciales.estado}</span></div>
              <p>{T.categorias.esenciales.texto}</p>
            </li>
            <li>
              <label htmlFor={`${id}-a`}><strong>{T.categorias.analitica.nombre}</strong>
                <input id={`${id}-a`} type="checkbox" role="switch" checked={analitica} onChange={(e) => setAnalitica(e.target.checked)} />
              </label>
              <p>{txtC(T.categorias.analitica.texto, trato)}</p>
            </li>
            <li>
              <label htmlFor={`${id}-p`}><strong>{T.categorias.publicidad.nombre}</strong>
                <input id={`${id}-p`} type="checkbox" role="switch" checked={publicidad} onChange={(e) => setPublicidad(e.target.checked)} />
              </label>
              <p>{T.categorias.publicidad.texto}</p>
            </li>
          </ul>
          <p className="jc-cookies-nota"><a href="/privacidad#cookies">{T.politica}</a></p>
          <div className="jc-cookies-b">
            <button type="button" onClick={() => decidir({ analitica, publicidad })}>{T.guardar}</button>
            {botones}
          </div>
        </>
      )}
    </section>
  );
}
