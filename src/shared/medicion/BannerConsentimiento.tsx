"use client";

// Aviso de cookies y panel de preferencias (diseño aprobado «Aviso de cookies, Jóvenes creaTIvos 2027»).
// - Banner: <section> no modal, sin botón de cerrar y sin robar el foco. Escritorio: flotante abajo a la derecha
//   (440 px). Celular: abajo a lo ancho, con los botones apilados; en el formulario va encima de la barra de «Siguiente».
//   Mientras se ve, la página suma abajo un espacio igual a su alto para que nada quede tapado.
// - Panel: <dialog> con showModal() (foco atrapado, Escape y foco de vuelta los da el navegador). La X y Escape
//   cierran sin guardar; si todavía no hay elección, vuelve el banner.
// - La lógica (Consent Mode, guardado, borrado de cookies) está en consentimiento.ts.
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { aplicarConsentimiento, type VentanaMedicion } from "./consentimiento";
import { INVENTARIO, notaTipo, type FilaCookie, type IdCategoria } from "./cookies";
import { EVENTO_PREFERENCIAS, type Consentimiento } from "./eventos";
import { TEXTOS_CONSENTIMIENTO as T, txtC, type Trato } from "./textosConsentimiento";
import "./consentimiento.css";

type Ventana = VentanaMedicion & { __jcMedicion?: boolean; __jcPais?: string };
const ventana = () => window as unknown as Ventana;

const Svg = ({ tam, children, grueso }: { tam: number; children: ReactNode; grueso?: number }) => (
  <svg className="ck-i" viewBox="0 0 24 24" width={tam} height={tam} aria-hidden="true" style={grueso ? { strokeWidth: grueso } : undefined}>{children}</svg>
);
const Escudo = ({ tam }: { tam: number }) => <Svg tam={tam}><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z" /><path d="M9 12l2.2 2.2L15.5 10" /></Svg>;
const Ajustes = () => <Svg tam={20}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Svg>;
const Candado = () => <Svg tam={18}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></Svg>;
const Info = () => <Svg tam={18}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></Svg>;
const Flecha = ({ arriba }: { arriba: boolean }) => <Svg tam={18}><path d={arriba ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></Svg>;
const Cerrar = () => <Svg tam={22}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
const Check = () => <Svg tam={14} grueso={2.4}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;

/** Nombre técnico (una cookie o clave real, sin espacios): va en monoespaciada. Los descriptivos, en la fuente normal. */
const codigo = (f: FilaCookie) => !/\s/.test(f.nombre);

function TablaCookies({ id, filas, trato, abierta }: { id: string; filas: FilaCookie[]; trato: Trato; abierta: boolean }) {
  const C = T.columnas;
  return (
    <div id={id} className="ck-det" hidden={!abierta}>
      {/* Escritorio: tabla de 4 columnas. Celular: lista apilada (CSS elige una). */}
      <table className="ck-tabla">
        <thead><tr><th scope="col">{C.nombre}</th><th scope="col">{C.de}</th><th scope="col">{C.para}</th><th scope="col">{C.dura}</th></tr></thead>
        <tbody>
          {filas.map((f) => {
            const nota = notaTipo(f);
            return (
              <tr key={f.nombre}>
                <th scope="row"><span className="ck-nom"><span className={codigo(f) ? "ck-cod" : undefined}>{f.nombre}</span>{nota ? <span className="ck-nota-t">{nota}</span> : null}</span></th>
                <td>{f.de}</td><td>{txtC(f.para, trato)}</td><td>{f.dura}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="ck-lista">
        {filas.map((f) => {
          const nota = notaTipo(f);
          return (
            <li key={f.nombre}>
              <span className="ck-nom"><span className={codigo(f) ? "ck-nom-t ck-cod" : "ck-nom-t"}>{f.nombre}</span>{nota ? <span className="ck-nota-t">{nota}</span> : null}</span>
              <dl>
                <dt>{C.de}</dt><dd>{f.de}</dd>
                <dt>{C.para}</dt><dd>{txtC(f.para, trato)}</dd>
                <dt>{C.dura}</dt><dd>{f.dura}</dd>
              </dl>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Mismo corte que el CSS (max-width: 760px): en celular el pie se apila y cambia de orden. */
const CONSULTA_CELULAR = "(max-width: 760px)";
function suscribirCelular(avisar: () => void) {
  const m = window.matchMedia(CONSULTA_CELULAR);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}
const esCelular = () => window.matchMedia(CONSULTA_CELULAR).matches;

export default function BannerConsentimiento() {
  const celular = useSyncExternalStore(suscribirCelular, esCelular, () => false);
  const [activo, setActivo] = useState(false);
  const [banner, setBanner] = useState(false);
  const [trato, setTrato] = useState<Trato>("tu");
  const [eleccion, setEleccion] = useState<Consentimiento>({ analitica: false, publicidad: false });
  const [ver, setVer] = useState<Record<IdCategoria, boolean>>({ necesarias: false, analitica: false, publicidad: false });
  const [anuncio, setAnuncio] = useState("");
  const dialogo = useRef<HTMLDialogElement>(null);
  const seccion = useRef<HTMLElement>(null);
  const botonConfig = useRef<HTMLButtonElement>(null);
  const volverAlBanner = useRef(false);
  const id = useId();

  const abrirPanel = useCallback(() => {
    const actual = ventana().__jcConsentimiento;
    setEleccion({ analitica: !!actual?.analitica, publicidad: !!actual?.publicidad });
    setVer({ necesarias: false, analitica: false, publicidad: false });
    setBanner(false);
    const d = dialogo.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    const w = ventana();
    if (!w.__jcMedicion) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la elección guardada y el país solo existen en el navegador
    setActivo(true);
    setTrato(w.__jcPais === "uy" ? "vos" : "tu");
    if (!w.__jcConsentimiento) setBanner(true);
    window.addEventListener(EVENTO_PREFERENCIAS, abrirPanel);
    return () => window.removeEventListener(EVENTO_PREFERENCIAS, abrirPanel);
  }, [abrirPanel]);

  // Mientras se ve el banner, la página suma abajo un espacio igual a su alto (ver consentimiento.css).
  useEffect(() => {
    const el = seccion.current;
    const raiz = document.documentElement;
    if (!banner || !el) return;
    raiz.setAttribute("data-ck-banner", "");
    const medir = () => raiz.style.setProperty("--ck-alto", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    medir();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      raiz.removeAttribute("data-ck-banner");
      raiz.style.removeProperty("--ck-alto");
    };
  }, [banner]);

  // Al volver el banner tras cerrar el panel sin elegir, el foco va a «Configurar preferencias» (el control que lo abrió).
  useEffect(() => {
    if (banner && volverAlBanner.current) {
      volverAlBanner.current = false;
      botonConfig.current?.focus();
    }
  }, [banner]);

  const alCerrar = () => {
    if (!ventana().__jcConsentimiento) {
      volverAlBanner.current = true;
      setBanner(true);
    }
  };

  const decidir = (c: Consentimiento) => {
    aplicarConsentimiento(c, ventana(), { doc: document, host: location.hostname, almacen: localStorage });
    setBanner(false);
    if (dialogo.current?.open) dialogo.current.close();
    setAnuncio(T.guardado);
    window.setTimeout(() => setAnuncio(""), 5000);
  };

  if (!activo) return null;
  const todas = { analitica: true, publicidad: true };
  const ninguna = { analitica: false, publicidad: false };
  const enlacePolitica = <a className="ck-enlace" href="/privacidad#cookies">{T.politica}</a>;

  const verBoton = (cat: IdCategoria) => (
    <button type="button" className="ck-txt ck-ver" aria-expanded={ver[cat]} aria-controls={`${id}-${cat}`} onClick={() => setVer((v) => ({ ...v, [cat]: !v[cat] }))}>
      {ver[cat] ? T.ocultarCookies : T.verCookies}<Flecha arriba={ver[cat]} />
    </button>
  );
  const interruptor = (cat: "analitica" | "publicidad") => {
    const on = eleccion[cat];
    return (
      <button type="button" role="switch" aria-checked={on} aria-labelledby={`${id}-t-${cat}`} className="ck-sw" onClick={() => setEleccion((e) => ({ ...e, [cat]: !e[cat] }))}>
        <span aria-hidden="true" className="ck-sw-txt">{on ? T.activadas : T.desactivadas}</span>
        <span aria-hidden="true" className="ck-sw-pista"><span className="ck-sw-bola">{on ? <Check /> : null}</span></span>
      </button>
    );
  };

  const pieSolo = <button key="solo" type="button" className="ck-txt ck-solo" onClick={() => decidir(ninguna)}>{T.soloNecesarias}</button>;
  const pieGuardar = <button key="guardar" type="button" className="ck-btn ck-ter ck-guardar" onClick={() => decidir(eleccion)}>{T.guardar}</button>;
  const pieTodas = <button key="todas" type="button" className="ck-btn ck-pri ck-todas" onClick={() => decidir(todas)}>{T.aceptarTodas}</button>;

  return (
    <>
      <p className="ck-solo-lector" role="status" aria-live="polite">{anuncio}</p>
      {banner ? (
        <section ref={seccion} className="ck-banner" aria-labelledby={`${id}-titulo`}>
          <div className="ck-cab"><Escudo tam={22} /><h2 id={`${id}-titulo`}>{T.titulo}</h2></div>
          <p className="ck-cuerpo">
            <span className="ck-largo">{txtC(T.cuerpo, trato)}</span>
            <span className="ck-corto">{txtC(T.cuerpoCorto, trato)}</span>{" "}
            {enlacePolitica}
          </p>
          <div className="ck-botones">
            <button type="button" className="ck-btn ck-pri" onClick={() => decidir(todas)}>{T.aceptarTodas}</button>
            <button type="button" className="ck-btn ck-ter" onClick={() => decidir(ninguna)}>{T.soloNecesarias}</button>
          </div>
          <button ref={botonConfig} type="button" className="ck-txt ck-config" aria-haspopup="dialog" onClick={abrirPanel}><Ajustes />{T.configurar}</button>
        </section>
      ) : null}

      <dialog ref={dialogo} className="ck-panel" aria-labelledby={`${id}-panel`} onClose={alCerrar}>
        <div className="ck-panel-cab">
          <h1 id={`${id}-panel`}>{T.tituloPanel}</h1>
          <button type="button" className="ck-x" aria-label={T.cerrar} onClick={() => dialogo.current?.close()}><Cerrar /></button>
        </div>
        <div className="ck-panel-cuerpo">
          <p className="ck-intro">{txtC(T.introPanel, trato)} {enlacePolitica}</p>

          <section className="ck-cat" aria-labelledby={`${id}-t-necesarias`}>
            <div className="ck-cat-cab">
              <h3 id={`${id}-t-necesarias`}>{T.categorias.necesarias.nombre}</h3>
              <span className="ck-siempre"><Candado />{T.siempreActivas}</span>
            </div>
            <p>{txtC(T.categorias.necesarias.texto, trato)}</p>
            <p className="ck-nota"><Info />{T.categorias.necesarias.nota}</p>
            {verBoton("necesarias")}
            <TablaCookies id={`${id}-necesarias`} filas={INVENTARIO.necesarias} trato={trato} abierta={ver.necesarias} />
          </section>

          <section className="ck-cat" aria-labelledby={`${id}-t-analitica`}>
            <div className="ck-cat-cab">
              <h3 id={`${id}-t-analitica`}>{T.categorias.analitica.nombre}</h3>
              {interruptor("analitica")}
            </div>
            <p>{T.categorias.analitica.texto}</p>
            {verBoton("analitica")}
            <TablaCookies id={`${id}-analitica`} filas={INVENTARIO.analitica} trato={trato} abierta={ver.analitica} />
          </section>

          <section className="ck-cat" aria-labelledby={`${id}-t-publicidad`}>
            <div className="ck-cat-cab">
              <h3 id={`${id}-t-publicidad`}>{T.categorias.publicidad.nombre}</h3>
              {interruptor("publicidad")}
            </div>
            <p>{T.categorias.publicidad.texto}</p>
            <p className="ck-nota"><Info />{txtC(T.categorias.publicidad.nota, trato)}</p>
            {verBoton("publicidad")}
            <TablaCookies id={`${id}-publicidad`} filas={INVENTARIO.publicidad} trato={trato} abierta={ver.publicidad} />
          </section>
        </div>
        {/* El orden del código es el visual, para que Tab lo siga: en escritorio, de izquierda a derecha, «Solo
            necesarias», «Guardar» y «Aceptar todas»; en celular, apilados de arriba abajo, al revés. */}
        <div className="ck-panel-pie">
          {celular ? [pieTodas, pieGuardar, pieSolo] : [pieSolo, pieGuardar, pieTodas]}
        </div>
      </dialog>
    </>
  );
}
