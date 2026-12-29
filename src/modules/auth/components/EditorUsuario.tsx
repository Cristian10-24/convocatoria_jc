"use client";
// Panel lateral para crear o editar un usuario. Adentro quedan también las acciones de acceso (contraseña, sesiones,
// desactivar), cada una con su confirmación. Los cambios se guardan juntos, con «Guardar cambios».
import { KeyRound, LoaderCircle, LogOut, Save, ShieldOff, UserCheck, UserPlus, UserX, type LucideIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { NOMBRE_PAIS, PAISES, type PaisSlug } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import { conPaises, NOMBRE_ROL, ROLES, type Rol } from "../config/roles";
import { TEXTO_ROL } from "../config/textos";
import type { VistaUsuario } from "../service";

export type AvisoUsuario = { tipo: "ok" | "error"; texto: string; clave?: string };
type Respuesta = { status: number; ok?: boolean; clave?: string; mensaje?: string; errores?: Record<string, string> };
type Accion = "clave" | "sesiones" | "segundo" | "desactivar" | "reactivar";

async function llamar(url: string, metodo: "POST" | "PATCH", cuerpo?: unknown): Promise<Respuesta> {
  try {
    const res = await fetch(url, {
      method: metodo,
      headers: cuerpo === undefined ? undefined : { "content-type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      credentials: "same-origin",
    });
    return { ...((await res.json().catch(() => ({}))) as Omit<Respuesta, "status">), status: res.status };
  } catch {
    return { status: 0, mensaje: "No hay conexión. Intenta otra vez." };
  }
}

const textoError = (r: Respuesta) =>
  r.mensaje ?? (r.errores ? Object.values(r.errores).join(" ") : r.status === 401 ? "Tu sesión terminó. Vuelve a entrar." : "No se pudo guardar.");

const ACCIONES: Record<Accion, { icono: LucideIcon; titulo: string; detalle: string; pregunta: (n: string) => string; texto: string; boton: string; listo: (n: string) => string; peligro?: boolean }> = {
  clave: {
    icono: KeyRound, titulo: "Restablecer contraseña", detalle: "Crea una contraseña temporal.", boton: "Restablecer",
    pregunta: (n) => `¿Restablecer la contraseña de ${n}?`, texto: "Creamos una contraseña temporal y cerramos sus sesiones. Deberá cambiarla al entrar.",
    listo: (n) => `Restableciste la contraseña de ${n}.`,
  },
  sesiones: {
    icono: LogOut, titulo: "Cerrar sus sesiones", detalle: "Tendrá que volver a entrar.", boton: "Cerrar sesiones",
    pregunta: (n) => `¿Cerrar las sesiones de ${n}?`, texto: "Tendrá que volver a entrar en todos sus dispositivos.", listo: (n) => `Cerramos todas las sesiones de ${n}.`,
  },
  segundo: {
    icono: ShieldOff, titulo: "Quitar el segundo paso", detalle: "Si perdió su celular y sus códigos.", boton: "Quitar", peligro: true,
    pregunta: (n) => `¿Quitar el segundo paso de ${n}?`, texto: "Entrará solo con la contraseña y cerraremos sus sesiones. Hazlo solo si confirmaste que es esa persona quien lo pide.",
    listo: (n) => `Quitamos el segundo paso de ${n}.`,
  },
  desactivar: {
    icono: UserX, titulo: "Desactivar usuario", detalle: "No podrá entrar. Puedes reactivarlo después.", boton: "Desactivar", peligro: true,
    pregunta: (n) => `¿Desactivar a ${n}?`, texto: "No podrá entrar al panel. Su historial se conserva y puedes reactivar el usuario cuando quieras.",
    listo: (n) => `${n} ya no puede entrar al panel.`,
  },
  reactivar: {
    icono: UserCheck, titulo: "Reactivar usuario", detalle: "Podrá entrar otra vez.", boton: "Reactivar",
    pregunta: (n) => `¿Reactivar a ${n}?`, texto: "Podrá entrar otra vez al panel con el mismo rol.", listo: (n) => `${n} ya puede entrar al panel.`,
  },
};

type Props = { usuario: VistaUsuario | null; esYo: boolean; alCerrar: () => void; alTerminar: (a: AvisoUsuario) => void };

export default function EditorUsuario({ usuario: u, esYo, alCerrar, alTerminar }: Props) {
  const id = useId();
  const [nombre, setNombre] = useState(u?.nombre ?? "");
  const [correo, setCorreo] = useState(u?.correo ?? "");
  const [rol, setRol] = useState<Rol>(u?.rol ?? "coordinador");
  const [paises, setPaises] = useState<PaisSlug[]>(u?.paises ?? []);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [accion, setAccion] = useState<Accion | null>(null);
  const [errorAccion, setErrorAccion] = useState("");
  const inactivo = u ? !u.activo : false;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || inactivo) return;
    const datos = { nombre: nombre.trim(), correo: correo.trim().toLowerCase(), rol, paises: conPaises(rol) ? paises : [] };
    // Solo viaja lo que cambió. Un usuario antiguo puede no tener correo: vacío se deja como estaba.
    const cambios: Partial<typeof datos> = {};
    if (u) {
      if (datos.nombre !== u.nombre) cambios.nombre = datos.nombre;
      if (datos.correo !== (u.correo ?? "")) cambios.correo = datos.correo;
      if (datos.rol !== u.rol) cambios.rol = datos.rol;
      if (cambios.rol || [...datos.paises].sort().join() !== [...u.paises].sort().join()) cambios.paises = datos.paises;
      if (!Object.keys(cambios).length) return alCerrar();
    }
    setOcupado(true);
    setGeneral("");
    const r = u ? await llamar(`/api/admin/usuarios/${u.id}`, "PATCH", cambios) : await llamar("/api/admin/usuarios", "POST", datos);
    setOcupado(false);
    if (r.ok) return alTerminar(u ? { tipo: "ok", texto: `Guardamos los cambios de ${datos.nombre}.` } : { tipo: "ok", texto: `Creaste el usuario de ${datos.nombre}.`, clave: r.clave });
    const deCampo = r.errores ?? {};
    setErrores(deCampo);
    // Lo que no corresponde a un campo visible se muestra arriba, para que ningún error se pierda.
    const visibles = ["nombre", "correo", "paises"];
    if (!Object.keys(deCampo).length || Object.keys(deCampo).some((k) => !visibles.includes(k))) setGeneral(textoError(r));
  }

  async function ejecutar() {
    if (!u || !accion || ocupado) return;
    setOcupado(true);
    setErrorAccion("");
    const base = `/api/admin/usuarios/${u.id}`;
    const r = accion === "clave" ? await llamar(`${base}/clave`, "POST") : accion === "sesiones" || accion === "segundo" ? await llamar(`${base}/${accion}`, "POST") : await llamar(base, "PATCH", { activo: accion === "reactivar" });
    setOcupado(false);
    if (r.ok) alTerminar({ tipo: "ok", texto: ACCIONES[accion].listo(u.nombre), clave: r.clave });
    else setErrorAccion(textoError(r));
  }

  const filaAccion = (a: Accion) => {
    const { icono: Icono, titulo, detalle, peligro } = ACCIONES[a];
    return (
      <button key={a} type="button" className={peligro ? "u-accion peligro" : "u-accion"} disabled={ocupado} onClick={() => { setErrorAccion(""); setAccion(a); }}>
        <Icono /><span><b>{titulo}</b><small>{detalle}</small></span>
      </button>
    );
  };
  const campo = (k: string) => ({ "aria-invalid": errores[k] ? true : undefined, "aria-describedby": errores[k] ? `${id}-${k}` : undefined });
  const error = (k: string) => (errores[k] ? <span id={`${id}-${k}`} className="err" role="alert">{errores[k]}</span> : null);
  const elegida = accion ? ACCIONES[accion] : null;

  return (
    <>
      <Cajon abierto alCerrar={alCerrar} titulo={<h2>{u ? "Editar usuario" : "Nuevo usuario"}</h2>} etiquetaCerrar="Cerrar sin guardar"
        pie={<>
          <button type="button" className="btn btn-borde" onClick={alCerrar}>{inactivo ? "Cerrar" : "Cancelar"}</button>
          {inactivo ? null : (
            <button type="submit" form={`${id}-f`} className="btn btn-primario" disabled={ocupado}>
              {ocupado && !accion ? <LoaderCircle className="giro" /> : u ? <Save /> : <UserPlus />}
              {ocupado && !accion ? "Guardando…" : u ? "Guardar cambios" : "Crear usuario"}
            </button>
          )}
        </>}>
        <form id={`${id}-f`} className="u-form" onSubmit={guardar} noValidate>
          {general ? <p className="aviso-panel mal" role="alert">{general}</p> : null}
          {inactivo ? <p className="ayuda">Este usuario está desactivado. Reactívalo para cambiar sus datos.</p> : null}
          <label className="campo"><span className="lbl">Nombre completo</span>
            <input className="input input-sm" value={nombre} disabled={inactivo} maxLength={80} autoComplete="off" onChange={(e) => setNombre(e.target.value)} {...campo("nombre")} />
            {error("nombre")}
          </label>
          <label className="campo"><span className="lbl">Correo</span>
            <input className="input input-sm" type="email" value={correo} disabled={inactivo} maxLength={120} placeholder="nombre@tocaunavida.org" autoComplete="off" autoCapitalize="none" spellCheck={false}
              onChange={(e) => setCorreo(e.target.value)} {...campo("correo")} />
            {u && !u.correo ? <span className="ayuda">Todavía entra con el usuario {u.usuario}. Agrega su correo para que entre con él.</span> : null}
            {error("correo")}
          </label>
          <label className="campo"><span className="lbl">Rol</span>
            <select className="input input-sm" value={rol} disabled={inactivo || esYo} onChange={(e) => setRol(e.target.value as Rol)}>
              {ROLES.map((r) => <option key={r} value={r}>{NOMBRE_ROL[r]}</option>)}
            </select>
            <span className="ayuda">{esYo ? "No puedes cambiar tu propio rol." : TEXTO_ROL[rol]}</span>
          </label>
          {conPaises(rol) ? (
            <fieldset className="u-paises" disabled={inactivo} aria-describedby={errores.paises ? `${id}-paises` : undefined}>
              <legend className="lbl">Países que puede ver</legend>
              {PAISES.map((p) => (
                <label key={p}>
                  <input type="checkbox" checked={paises.includes(p)} onChange={(e) => setPaises(e.target.checked ? [...paises, p] : paises.filter((x) => x !== p))} />
                  <Bandera pais={p} />
                  {NOMBRE_PAIS[p]}
                </label>
              ))}
              {error("paises")}
            </fieldset>
          ) : null}
          {u ? null : <p className="ayuda">Al crear el usuario verás una contraseña temporal. La persona la cambia en su primer ingreso.</p>}
        </form>
        {u ? (
          <section aria-labelledby={`${id}-acceso`}>
            <h3 id={`${id}-acceso`} className="lbl">Acceso</h3>
            {inactivo ? filaAccion("reactivar") : (["clave", "sesiones", ...(esYo ? [] : [...(u.segundoPaso ? ["segundo"] : []), "desactivar"])] as Accion[]).map(filaAccion)}
          </section>
        ) : null}
      </Cajon>
      {u && elegida ? (
        <Confirmacion titulo={elegida.pregunta(u.nombre)} texto={elegida.texto} boton={elegida.boton} icono={<elegida.icono />} peligro={elegida.peligro}
          ocupado={ocupado} error={errorAccion} alConfirmar={ejecutar} alCerrar={() => setAccion(null)} />
      ) : null}
    </>
  );
}
