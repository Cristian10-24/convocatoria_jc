"use client";

// Banner de cookies [PROVISIONAL: texto por aprobar con la Fundación]. Barra pequeña abajo, no modal (no tapa la
// página ni atrapa el foco), con "Aceptar" y "Rechazar" del mismo peso visual. La decisión queda en este navegador
// y se comunica a GTM con Consent Mode: sin aceptar, GA4 y Meta Pixel no guardan cookies ni envían datos.
// Solo se monta si hay GTM configurado; el botón "Preferencias de cookies" del pie lo vuelve a abrir.
import { useEffect, useState } from "react";
import { CLAVE_CONSENTIMIENTO, EVENTO_PREFERENCIAS, medir } from "./eventos";
import "./consentimiento.css";

type Decision = "aceptado" | "rechazado";
type Ventana = Window & { __jcMedicion?: boolean; __jcPais?: string; __jcConsentimiento?: Decision | null; gtag?: (...a: unknown[]) => void };

export const TEXTOS_CONSENTIMIENTO = {
  // [PROVISIONAL] Texto por aprobar con la Fundación y la Política de privacidad.
  titulo: "Cookies de medición",
  cuerpo: {
    tu: "Con tu permiso usamos cookies de Google Analytics y Meta para saber cómo llegan las personas a la convocatoria y mejorarla. Nunca les enviamos lo que escribes en el formulario.",
    vos: "Con tu permiso usamos cookies de Google Analytics y Meta para saber cómo llegan las personas a la convocatoria y mejorarla. Nunca les enviamos lo que escribís en el formulario.",
  },
  aceptar: "Aceptar",
  rechazar: "Rechazar",
  mas: "Política de privacidad",
} as const;

export default function BannerConsentimiento() {
  const [visible, setVisible] = useState(false);
  // Voseo en las páginas de Uruguay (el país lo deja el script inicial según la ruta).
  const [vos, setVos] = useState(false);

  useEffect(() => {
    const w = window as Ventana;
    if (!w.__jcMedicion) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la decisión guardada solo existe en el navegador
    setVos(w.__jcPais === "uy");
    if (!w.__jcConsentimiento) setVisible(true);
    const abrir = () => setVisible(true);
    window.addEventListener(EVENTO_PREFERENCIAS, abrir);
    return () => window.removeEventListener(EVENTO_PREFERENCIAS, abrir);
  }, []);

  const decidir = (v: Decision) => {
    const w = window as Ventana;
    const estado = v === "aceptado" ? "granted" : "denied";
    w.gtag?.("consent", "update", { ad_storage: estado, ad_user_data: estado, ad_personalization: estado, analytics_storage: estado });
    w.__jcConsentimiento = v;
    try {
      localStorage.setItem(CLAVE_CONSENTIMIENTO, JSON.stringify({ v, t: Date.now() }));
    } catch {
      /* navegador sin almacenamiento: se vuelve a preguntar en la próxima página */
    }
    medir("consentimiento_actualizado", { consentimiento: v });
    setVisible(false);
  };

  if (!visible) return null;
  return (
    <section className="jc-cookies" role="region" aria-label={TEXTOS_CONSENTIMIENTO.titulo}>
      <p>
        <strong>{TEXTOS_CONSENTIMIENTO.titulo}.</strong> {TEXTOS_CONSENTIMIENTO.cuerpo[vos ? "vos" : "tu"]}{" "}
        <a href="/privacidad">{TEXTOS_CONSENTIMIENTO.mas}</a>
      </p>
      <div className="jc-cookies-b">
        <button type="button" onClick={() => decidir("rechazado")}>{TEXTOS_CONSENTIMIENTO.rechazar}</button>
        <button type="button" onClick={() => decidir("aceptado")}>{TEXTOS_CONSENTIMIENTO.aceptar}</button>
      </div>
    </section>
  );
}
