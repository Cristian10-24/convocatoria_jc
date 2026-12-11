// Pie institucional del paso 1 rediseñado: Fundación ROFÉ, política de privacidad, correo de contacto y las
// preferencias de cookies (las que en los demás pasos van bajo la tarjeta).
import { CONTACTO } from "@/shared/config/sitio";
import BotonPreferencias from "@/shared/medicion/BotonPreferencias";
import Icono from "@/shared/ui/Icono";
import { IU } from "../config/interfaz";
import type { InicioPais } from "../config/tipos";

export default function PieInicio({ inicio }: { inicio: InicioPais }) {
  return (
    <footer className="p1-pie">
      <div className="wrap fw">
        <a className="p1-pie-marca" href={inicio.pie.enlace} target="_blank" rel="noopener">
          <img src="/inscripcion/logo-rofe.webp" alt="" width={156} height={72} loading="lazy" decoding="async" />
          <span>{inicio.pie.fundacion}</span>
          <span className="solo-lector"> {IU.pestanaNueva}</span>
        </a>
        <div className="p1-pie-enl">
          <a href="/privacidad" target="_blank" rel="noopener">{inicio.pie.privacidad}</a>
          <a href={`mailto:${CONTACTO.correo}`}><Icono nombre="sobre" tam={16} />{CONTACTO.correo}</a>
          <BotonPreferencias className="f-legal-btn" />
        </div>
      </div>
    </footer>
  );
}
