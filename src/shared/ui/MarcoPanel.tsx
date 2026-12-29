"use client";
// Marco común de las páginas del panel: menú lateral que se contrae, menú hamburguesa a la derecha en tableta y
// celular, y modo claro u oscuro. Solo presentación: quién está conectado y qué secciones ve lo decide la página (con
// el módulo auth). Parte del sistema `.ad`; todo lo propio cuelga de `.ad.marco`, así no toca el acceso ni el sitio.
import { Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import NavPanel, { paginaActual, type SeccionPanel } from "./NavPanel";
import Cajon from "./panel/Cajon";
import { COOKIE_MENU, COOKIE_TEMA, guardarPreferencia, type Tema } from "./panel/preferencias";
import "./marco-panel.css";
import "./panel/componentes.css";

type Props = {
  secciones: SeccionPanel[];
  nombre: string;
  rol: string;
  salir: ReactNode;
  /** Página de «Mi cuenta». */
  rutaCuenta?: string;
  temaInicial?: Tema;
  contraidoInicial?: boolean;
  children: ReactNode;
};

const OSCURO = "(prefers-color-scheme: dark)";
const MEDIANA = "(min-width: 901px) and (max-width: 1300px)";
const suscribirA = (consulta: string) => (f: () => void) => {
  const m = window.matchMedia(consulta);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
};
const suscribir = suscribirA(OSCURO), suscribirMediana = suscribirA(MEDIANA);

const Marca = () => (
  <span className="marco-marca">
    <img src="/logo-jc-redondo.webp" alt="" width={44} height={39} />
    <span className="marco-texto"><b>Jóvenes creaTIvos</b><small>Convocatoria 2027</small></span>
  </span>
);

export default function MarcoPanel({ secciones, nombre, rol, salir, rutaCuenta, temaInicial, contraidoInicial = false, children }: Props) {
  const [tema, setTema] = useState(temaInicial);
  const [elegido, setElegido] = useState(contraidoInicial);
  // En una pantalla mediana el menú abierto tapa el contenido: empieza contraído, sin tocar lo que la persona eligió.
  const mediana = useSyncExternalStore(suscribirMediana, () => window.matchMedia(MEDIANA).matches, () => false);
  const [abre, setAbre] = useState(false);
  const encima = mediana && abre, contraido = mediana ? !abre : elegido;
  const lateral = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!encima) return;
    const fuera = (e: Event) => { if (!lateral.current?.contains(e.target as Node)) setAbre(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbre(false); };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("focusin", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("focusin", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [encima]);
  const [menu, setMenu] = useState(false);
  const delDispositivo = useSyncExternalStore(suscribir, () => window.matchMedia(OSCURO).matches, () => false);
  const oscuro = tema ? tema === "oscuro" : delDispositivo;
  const ruta = usePathname();
  const actual = paginaActual(ruta, secciones), enCuenta = ruta === rutaCuenta;
  const titulo = enCuenta ? "Mi cuenta" : (actual.href !== actual.seccion?.href && actual.seccion?.paginas?.find((p) => p.href === actual.href)?.texto) || actual.seccion?.texto || "Panel";

  const cambiarTema = () => {
    const nuevo: Tema = oscuro ? "claro" : "oscuro";
    setTema(nuevo);
    guardarPreferencia(COOKIE_TEMA, nuevo);
  };
  const contraer = (v: boolean) => {
    if (mediana) return setAbre(!v);
    setElegido(v);
    guardarPreferencia(COOKIE_MENU, v ? "contraido" : "abierto");
  };
  const textoTema = oscuro ? "Modo claro" : "Modo oscuro";
  const pie = (
    <div className="marco-pie">
      <div className="marco-usuario marco-texto"><b>{nombre}</b><small>{rol}</small></div>
      {rutaCuenta ? (
        <Link href={rutaCuenta} className={enCuenta ? "marco-item is-on" : "marco-item"} title="Mi cuenta" aria-current={enCuenta ? "page" : undefined} onClick={() => { setMenu(false); setAbre(false); }}>
          <UserRound /><span className="marco-texto">Mi cuenta</span>
        </Link>
      ) : null}
      <button type="button" className="marco-item" title={textoTema} onClick={cambiarTema}>
        {oscuro ? <Sun /> : <Moon />}<span className="marco-texto">{textoTema}</span>
      </button>
      {salir}
    </div>
  );

  return (
    <div className="ad marco" data-tema={tema}>
      <aside ref={lateral} className={contraido ? "marco-lateral contraido" : encima ? "marco-lateral abre" : "marco-lateral"} aria-label="Menú">
        <div className="marco-cab">
          {contraido ? null : <Marca />}
          <button type="button" className="btn-ico" aria-label={contraido ? "Abrir el menú" : "Contraer el menú"} title={contraido ? "Abrir el menú" : "Contraer el menú"}
            aria-expanded={!contraido} onClick={() => contraer(!contraido)}>
            {contraido ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
        {/* Una sección con páginas abre el menú: contraído no se verían. */}
        <NavPanel secciones={secciones} alElegir={(conPaginas) => { if (conPaginas && contraido) contraer(false); else if (!conPaginas) setAbre(false); }} />
        {pie}
      </aside>
      <div className="marco-cuerpo">
        <header className="marco-movil">
          <img src="/logo-jc-redondo.webp" alt="Jóvenes creaTIvos" width={40} height={35} />
          <span>{titulo}</span>
          <button type="button" className="btn-ico" aria-label="Abrir el menú" aria-haspopup="dialog" onClick={() => setMenu(true)}><Menu /></button>
        </header>
        <main className="marco-contenido">{children}</main>
      </div>
      <Cajon abierto={menu} alCerrar={() => setMenu(false)} titulo={<Marca />} etiquetaCerrar="Cerrar el menú" clase="cajon-menu" cerrarFuera>
        <NavPanel secciones={secciones} alElegir={(conPaginas) => { if (!conPaginas) setMenu(false); }} />
        {pie}
      </Cajon>
    </div>
  );
}
