"use client";
// «Mi cuenta»: quién soy en el panel y mi segundo paso (activarlo, códigos nuevos o quitarlo).
import { KeyRound, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Cajon from "@/shared/ui/panel/Cajon";
import { RUTA_SEGUNDO } from "../config/acceso";
import { conPaises, NOMBRE_ROL } from "../config/roles";
import { TEXTOS_SEGUNDO as T, textoErrorSegundo } from "../config/textosSegundo";
import type { EstadoSegundo } from "../segundo/service";
import type { UsuarioSesion } from "../service";
import CampoClave from "./CampoClave";
import CampoCodigo from "./CampoCodigo";
import CodigosRecuperacion from "./CodigosRecuperacion";
import { pedirSegundo } from "./pedirSegundo";
import "./segundo.css";
import "./usuarios.css";

const fecha = new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });
const POCOS = 3;

export default function MiCuenta({ usuario: u, estado }: { usuario: UsuarioSesion; estado: EstadoSegundo }) {
  const [abierto, setAbierto] = useState<"renovar" | "quitar" | null>(null);
  const [clave, setClave] = useState("");
  const [codigo, setCodigo] = useState("");
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const [error, setError] = useState<{ de?: string; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  /** Siendo obligatorio no se queda sin él: al quitarlo, el panel pide activarlo en el celular nuevo. */
  const cambia = estado.obligatorio;
  const abrir = (v: "renovar" | "quitar") => { setClave(""); setCodigo(""); setCodigos(null); setError(null); setAbierto(v); };
  const cerrar = () => { if (codigos) window.location.reload(); else setAbierto(null); };
  async function enviar() {
    if (ocupado || !abierto) return;
    setOcupado(true);
    setError(null);
    const r = await pedirSegundo("/api/auth/segundo", abierto === "renovar" ? { accion: "renovar", clave } : { accion: "quitar", clave, codigo });
    setOcupado(false);
    if (!r.ok) return setError({ de: r.error, texto: textoErrorSegundo(r) });
    if (r.codigos) setCodigos(r.codigos);
    else window.location.reload();
  }

  return (
    <>
      <div className="t-cab"><div><h1>Mi cuenta</h1><p>Tus datos en el panel y cómo entras.</p></div></div>
      <section className="caja sp-caja" aria-labelledby="cu-datos">
        <h2 id="cu-datos" className="h-caja">Tus datos</h2>
        <dl className="sp-datos">
          <div><dt>Nombre</dt><dd>{u.nombre}</dd></div>
          <div><dt>Correo</dt><dd>{u.correo ?? `Usuario ${u.usuario}, sin correo`}</dd></div>
          <div><dt>Rol</dt><dd>{NOMBRE_ROL[u.rol]}</dd></div>
          <div><dt>Países que ves</dt><dd>{conPaises(u.rol) ? u.paises.map((p) => NOMBRE_PAIS[p]).join(", ") || "Ninguno" : "Todos"}</dd></div>
        </dl>
        <p className="ayuda">Si algo está mal, pide a Administración que lo corrija.</p>
      </section>
      <section className="caja sp-caja" aria-labelledby="cu-paso">
        <div className="sp-titulo">
          <h2 id="cu-paso" className="h-caja">Segundo paso al entrar</h2>
          <span className={estado.activo ? "chip c-si" : "chip c-alerta"}>{estado.activo ? "Activo" : "Sin activar"}</span>
        </div>
        {estado.activo ? (
          <>
            <p>Además de la contraseña, el panel te pide un código de tu celular{estado.desde ? ` desde el ${fecha.format(new Date(estado.desde))}` : ""}.</p>
            <p className={estado.recuperacion < POCOS ? "aviso-panel sp-pocos" : "ayuda"}>
              {estado.recuperacion === 0 ? "No te quedan códigos de recuperación. Crea unos nuevos." : estado.recuperacion === 1 ? "Te queda 1 código de recuperación." : `Te quedan ${estado.recuperacion} códigos de recuperación.`}
              {estado.recuperacion > 0 && estado.recuperacion < POCOS ? " Conviene crear unos nuevos." : ""}
            </p>
            <div className="sp-acciones">
              <button type="button" className="btn btn-borde" onClick={() => abrir("renovar")}><KeyRound />Crear códigos nuevos</button>
              <button type="button" className={estado.obligatorio ? "btn btn-texto" : "btn btn-texto sp-quitar"} onClick={() => abrir("quitar")}>
                {estado.obligatorio ? <Smartphone /> : <ShieldOff />}{estado.obligatorio ? "Cambiar de celular" : "Quitar el segundo paso"}
              </button>
            </div>
            <p className="ayuda">{estado.obligatorio ? "Administración lo pide a todo el equipo." : "Si cambias de celular, quítalo y actívalo otra vez en el nuevo."}</p>
          </>
        ) : (
          <>
            <p>{T.subtitulo}</p>
            <div className="sp-acciones"><Link className="btn btn-primario" href={RUTA_SEGUNDO}><ShieldCheck />Activar</Link></div>
          </>
        )}
      </section>
      {abierto ? (
        <Cajon abierto alCerrar={cerrar} titulo={<h2>{abierto === "renovar" ? (codigos ? T.tituloCodigos : "Crear códigos nuevos") : cambia ? "Cambiar de celular" : "Quitar el segundo paso"}</h2>} etiquetaCerrar="Cerrar"
          pie={codigos ? <button type="button" className="btn btn-primario" onClick={cerrar}>{T.guardados}</button> : <>
            <button type="button" className="btn btn-borde" onClick={cerrar}>Cancelar</button>
            <button type="submit" form="cu-f" className={abierto === "quitar" && !cambia ? "btn btn-peligro" : "btn btn-primario"} disabled={ocupado || !clave || (abierto === "quitar" && !codigo)}>
              {ocupado ? T.revisando : abierto === "quitar" ? (cambia ? T.continuar : "Quitar") : "Crear códigos"}
            </button>
          </>}>
          {codigos ? <div className="u-form"><p>{T.subtituloCodigos}</p><CodigosRecuperacion codigos={codigos} /></div> : (
            <form id="cu-f" className="u-form acceso-cajon" onSubmit={(e) => { e.preventDefault(); void enviar(); }} noValidate>
              <p>{abierto === "renovar" ? "Los códigos anteriores dejan de servir." : cambia ? "Quitamos el del celular anterior, cerramos tus otras sesiones y lo activas en el nuevo." : "Entrarás solo con la contraseña y cerraremos tus otras sesiones."}</p>
              {error && error.de !== "clave" && error.de !== "codigo" ? <p className="aviso-panel mal" role="alert">{error.texto}</p> : null}
              <CampoClave id="cu-clave" etiqueta={T.claveActual} valor={clave} cambiar={setClave} autoComplete="current-password" error={error?.de === "clave" ? error.texto : undefined} />
              {abierto === "quitar" ? <CampoCodigo id="cu-codigo" etiqueta="Código de la app o de recuperación" valor={codigo} cambiar={setCodigo} error={error?.de === "codigo" ? error.texto : undefined} recuperacion /> : null}
            </form>
          )}
        </Cajon>
      ) : null}
    </>
  );
}
