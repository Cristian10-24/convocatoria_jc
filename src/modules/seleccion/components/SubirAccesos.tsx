"use client";
// Asistente para subir los accesos: Archivo, Columnas, Revisar y Confirmar. El archivo se queda en el navegador y se envía en
// cada paso; el servidor lo vuelve a revisar completo al importar y rechaza si algo cambió desde la revisión.
import { ArrowLeft, Check, CircleCheck, Download, FileSpreadsheet, Info, LoaderCircle, TriangleAlert, Undo2, Upload, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { celdaCsv } from "@/shared/security/exportacion";
import { DATOS, enlaceValido, MAX_ARCHIVO, NOMBRE_DATO, NOMBRE_PROBLEMA, TIPOS_PROBLEMA, type Dato, type TipoProblema } from "../accesos/config";
import type { Muestra, Resumen } from "../accesos/service";
import DeshacerCarga from "./DeshacerCarga";
import { guardarArchivo, textoError } from "./peticiones";

const RUTA = "/admin/seleccion/fase-2?vista=accesos";
const PASOS = ["Archivo", "Columnas", "Revisar", "Confirmar"];
const IGUAL = "igual";
const VISIBLES = 200;
const numero = new Intl.NumberFormat("es", { useGrouping: "always" });

type Leido = { columnas: string[]; filas: number; sugerida: Record<Dato, number>; muestra: Muestra };
type Eleccion = Record<Dato, string>;
type Final = { id: string; archivo: string; personas: number; seguiranSin: number };

export default function SubirAccesos({ ultimaDescarga }: { ultimaDescarga: string }) {
  const [paso, setPaso] = useState(1);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [leido, setLeido] = useState<Leido | null>(null);
  const [eleccion, setEleccion] = useState<Eleccion>({ numero: "", usuario: "", clave: "", enlace: "" });
  const [url, setUrl] = useState("");
  const [muestra, setMuestra] = useState<Muestra | null>(null);
  const [ya, setYa] = useState<"dejar" | "cambiar">("dejar");
  const [hayYa, setHayYa] = useState(false);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [ver, setVer] = useState<TipoProblema | "">("");
  const [fin, setFin] = useState<Final | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [arrastra, setArrastra] = useState(false);
  const [deshacer, setDeshacer] = useState(false);
  const [deshecho, setDeshecho] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const primero = useRef(true);

  // Al cambiar de paso, el foco va al título del paso (y los lectores de pantalla lo anuncian).
  useEffect(() => {
    if (primero.current) primero.current = false;
    else titulo.current?.focus();
  }, [paso, deshecho]);

  const igual = eleccion.enlace === IGUAL;
  const elegidas = DATOS.map((d) => eleccion[d]);
  const repetida = elegidas.some((c, i) => c !== "" && elegidas.indexOf(c) !== i);
  const completa = elegidas.every((c) => c !== "") && !repetida && (!igual || enlaceValido(url.trim()));
  const relacionDe = (e: Eleccion, u: string) => ({ numero: Number(e.numero), usuario: Number(e.usuario), clave: Number(e.clave), enlace: e.enlace === IGUAL ? null : Number(e.enlace), ...(e.enlace === IGUAL ? { url: u.trim() } : {}) });

  async function pedir<T>(campos: Record<string, string>): Promise<{ datos: T } | { status: number; mensaje: string }> {
    const cuerpo = new FormData();
    for (const [k, v] of Object.entries(campos)) cuerpo.set(k, v);
    cuerpo.set("archivo", archivo!);
    try {
      const res = await fetch("/api/admin/seleccion/accesos", { method: "POST", body: cuerpo, credentials: "same-origin" });
      const json = (await res.json().catch(() => ({}))) as T & { mensaje?: string };
      return res.ok ? { datos: json } : { status: res.status, mensaje: json.mensaje ?? textoError(res.status) };
    } catch {
      // También pasa si el archivo cambió en el equipo después de elegirlo.
      return { status: 0, mensaje: "No pudimos enviar el archivo. Si lo cambiaste después de elegirlo, elígelo otra vez. Si no, revisa tu conexión." };
    }
  }

  function elegir(f: File | undefined) {
    setError("");
    if (!f) return;
    if (!/\.(xlsx|csv)$/i.test(f.name)) return setError("Elige un archivo de Excel (.xlsx) o CSV (.csv).");
    if (f.size > MAX_ARCHIVO) return setError("El archivo pesa más de 4 MB.");
    setArchivo(f);
    setLeido(null);
    setResumen(null);
  }

  async function leer() {
    setOcupado(true);
    setError("");
    const r = await pedir<Leido>({ paso: "leer" });
    setOcupado(false);
    if (!("datos" in r)) return setError(r.mensaje);
    const s = r.datos.sugerida;
    const texto = (i: number) => (i >= 0 ? String(i) : "");
    setLeido(r.datos);
    setEleccion({ numero: texto(s.numero), usuario: texto(s.usuario), clave: texto(s.clave), enlace: texto(s.enlace) });
    setMuestra(DATOS.every((d) => s[d] >= 0) ? r.datos.muestra : null);
    setPaso(2);
  }

  // La muestra se pide otra vez al cambiar una columna: el servidor tapa la que se eligió como contraseña.
  async function cambiar(e: Eleccion, u = url) {
    setEleccion(e);
    setMuestra(null);
    setError("");
    const c = DATOS.map((d) => e[d]);
    if (c.some((x) => x === "") || new Set(c).size < 4 || (e.enlace === IGUAL && !enlaceValido(u.trim()))) return;
    const r = await pedir<Leido>({ paso: "leer", relacion: JSON.stringify(relacionDe(e, u)) });
    if ("datos" in r) setMuestra(r.datos.muestra);
  }

  async function revisar(opcion = ya) {
    setOcupado(true);
    setError("");
    const r = await pedir<Resumen>({ paso: "revisar", relacion: JSON.stringify(relacionDe(eleccion, url)), ya: opcion });
    setOcupado(false);
    if (!("datos" in r)) return setError(r.mensaje);
    setYa(opcion);
    setResumen(r.datos);
    setHayYa((h) => h || r.datos.conservan > 0 || r.datos.cambian > 0);
    setVer("");
    setPaso(3);
  }

  async function importar() {
    if (!resumen || ocupado) return;
    setOcupado(true);
    setError("");
    const r = await pedir<Omit<Final, "archivo">>({ paso: "importar", relacion: JSON.stringify(relacionDe(eleccion, url)), ya, huella: resumen.huella });
    setOcupado(false);
    if ("datos" in r) {
      setFin({ ...r.datos, archivo: archivo!.name });
      return setPaso(5);
    }
    if (r.status !== 409) return setError(r.mensaje);
    await revisar();
    setError("Algo cambió desde que revisaste el archivo y no importamos nada. Esta es la revisión actualizada.");
  }

  function bajarProblemas() {
    if (!resumen) return;
    const filas = [["Fila", "Número de inscripción", "Usuario", "Qué pasa"], ...resumen.problemas.map((p) => [p.fila, p.numero, p.usuario, p.motivo])];
    guardarArchivo(new Blob([`\uFEFF${filas.map((f) => f.map((c) => celdaCsv(c, ";")).join(";")).join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8" }), "filas-para-revisar.csv");
  }

  const atras = <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => { setError(""); setPaso(paso - 1); }}><ArrowLeft />Atrás</button>;
  const giro = <LoaderCircle className="giro" />;
  const avisoError = error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null;
  const visibles = resumen?.problemas.filter((p) => !ver || p.tipo === ver) ?? [];

  if (deshecho) {
    return (
      <section className="caja se-angosta">
        <h2 ref={titulo} tabIndex={-1} className="se-listo"><CircleCheck />{deshecho}</h2>
        <div className="se-pie"><Link className="btn btn-primario" href={RUTA}>Ver la lista</Link></div>
      </section>
    );
  }
  return (
    <>
      <ol className="se-pasos" aria-label="Pasos para subir los accesos">
        {PASOS.map((t, i) => (
          <li key={t} className={paso === i + 1 ? "is-on" : paso > i + 1 ? "hecho" : undefined} aria-current={paso === i + 1 ? "step" : undefined}>
            <span aria-hidden="true">{paso > i + 1 ? <Check /> : i + 1}</span><span className="se-paso-t">{t}</span>{paso > i + 1 ? <span className="solo-lector"> (listo)</span> : null}
          </li>
        ))}
      </ol>

      {paso === 1 ? (
        <div className="se-dos">
          <section className="caja se-caja" aria-label="Subir el archivo">
            <h2 ref={titulo} tabIndex={-1} className="h-caja">Sube la lista con los accesos</h2>
            {avisoError}
            <input ref={entrada} type="file" hidden accept=".xlsx,.csv" onChange={(e) => { elegir(e.target.files?.[0]); e.target.value = ""; }} />
            {archivo ? (
              <div className="se-archivo"><FileSpreadsheet /><div><b>{archivo.name}</b><span className="sub-celda">{numero.format(Math.max(1, Math.round(archivo.size / 1024)))} KB</span></div>
                <button type="button" className="btn-ico" aria-label="Quitar el archivo" title="Quitar el archivo" disabled={ocupado} onClick={() => setArchivo(null)}><X /></button></div>
            ) : (
              <div className={arrastra ? "se-soltar is-on" : "se-soltar"} onDragOver={(e) => { e.preventDefault(); setArrastra(true); }} onDragLeave={() => setArrastra(false)}
                onDrop={(e) => { e.preventDefault(); setArrastra(false); elegir(e.dataTransfer.files[0]); }}>
                <FileSpreadsheet /><p>Arrastra el archivo aquí o elígelo en tu equipo.</p>
                <button type="button" className="btn btn-borde" onClick={() => entrada.current?.click()}><Upload />Elegir archivo</button>
                <p className="ayuda">Excel (.xlsx) o CSV (.csv), hasta 4 MB.</p>
              </div>
            )}
            <div className="se-pie"><Link className="btn btn-texto" href={RUTA}>Cancelar</Link>
              <button type="button" className="btn btn-primario" disabled={!archivo || ocupado} onClick={() => void leer()}>{ocupado ? giro : null}{ocupado ? "Leyendo…" : "Continuar"}</button></div>
          </section>
          <section className="caja se-caja" aria-label="Cómo se hace">
            <h2 className="h-caja">Cómo se hace</h2>
            <ol className="se-guia"><li>Descarga la lista en Accesos.</li><li>Crea los usuarios en la plataforma de la prueba.</li><li>Llena las columnas Usuario, Contraseña y Enlace de ese mismo archivo.</li><li>Súbelo aquí.</li></ol>
            <p className="ayuda">{ultimaDescarga}</p>
          </section>
        </div>
      ) : null}

      {paso === 2 && leido ? (
        <section className="caja se-caja" aria-label="Relacionar columnas">
          <div><h2 ref={titulo} tabIndex={-1} className="h-caja">¿Qué trae cada columna?</h2><p className="ayuda">Las elegimos por el nombre. Revisa que estén bien. El archivo tiene {numero.format(leido.filas)} filas con datos.</p></div>
          {avisoError}
          <div className="se-columnas">
            {DATOS.map((d) => (
              <label key={d} className="campo"><span className="lbl">{NOMBRE_DATO[d]}</span>
                <select className="input input-sm" value={eleccion[d]} onChange={(e) => void cambiar({ ...eleccion, [d]: e.target.value })}>
                  <option value="" disabled>Elige una columna</option>
                  {leido.columnas.map((c, i) => <option key={i} value={i}>{c}</option>)}
                  {d === "enlace" ? <option value={IGUAL}>El mismo para todas las personas</option> : null}
                </select></label>
            ))}
          </div>
          {repetida ? <p className="err" role="alert">Cada dato debe salir de una columna distinta.</p> : null}
          {igual ? (
            <label className="campo se-url"><span className="lbl">Enlace de la plataforma</span>
              <input className="input input-sm" type="url" inputMode="url" placeholder="https://" maxLength={500} value={url} aria-invalid={Boolean(url) && !enlaceValido(url.trim())}
                onChange={(e) => { setUrl(e.target.value); setMuestra(null); }} onBlur={() => void cambiar(eleccion)} />
              {url && !enlaceValido(url.trim()) ? <span className="err">El enlace debe empezar por https://</span> : null}</label>
          ) : null}
          {muestra ? (
            <div><h3 className="se-h3">Así se leen las primeras filas</h3>
              <div className="se-tabla"><div className="tbl-marco" tabIndex={0} role="region" aria-label="Primeras filas"><table className="tbl tb">
                <thead><tr>{DATOS.map((d) => <th key={d} scope="col">{NOMBRE_DATO[d]}</th>)}</tr></thead>
                <tbody>{muestra.map((m, i) => (
                  <tr key={i}>{DATOS.map((d) => <td key={d} className="se-corta"><span className="tb-et">{NOMBRE_DATO[d]}: </span>{m[d] || "(vacío)"}</td>)}</tr>
                ))}</tbody></table></div></div></div>
          ) : null}
          <div className="se-pie">{atras}<button type="button" className="btn btn-primario" disabled={!completa || ocupado} onClick={() => void revisar()}>{ocupado ? giro : null}{ocupado ? "Revisando…" : "Continuar"}</button></div>
        </section>
      ) : null}

      {paso === 3 && resumen ? (
        <>
          {avisoError}
          <section className="caja se-cifras" aria-label="Resultado de la revisión">
            <div className="se-cifra"><span>Correctas</span><b className={resumen.correctas ? "se-bien" : undefined}>{numero.format(resumen.correctas)}</b><span className="sub-celda">Listas para importar</span></div>
            {TIPOS_PROBLEMA.map((t) => {
              const n = resumen.problemas.filter((p) => p.tipo === t).length;
              return n ? (
                <button key={t} type="button" className={ver === t ? "se-cifra is-on" : "se-cifra"} aria-pressed={ver === t} onClick={() => setVer(ver === t ? "" : t)}><span>{NOMBRE_PROBLEMA[t]}</span><b className="se-pend">{numero.format(n)}</b><span className="sub-celda">{ver === t ? "Ver todas" : "Ver filas"}</span></button>
              ) : <div key={t} className="se-cifra"><span>{NOMBRE_PROBLEMA[t]}</span><b>0</b></div>;
            })}
          </section>
          <section className="caja tb-caja" aria-label="Filas para revisar">
            <div className="se-cab">
              <div><h2 ref={titulo} tabIndex={-1} className="h-caja">{resumen.problemas.length ? (ver ? NOMBRE_PROBLEMA[ver] : "Filas para revisar") : "Todas las filas están bien"}</h2>
                {resumen.problemas.length ? <p className="ayuda">Estas filas no entran, para que nadie reciba el acceso de otra persona. Puedes seguir y subir después solo las corregidas.</p> : null}
                {resumen.conservan ? <p className="ayuda">{numero.format(resumen.conservan)} {resumen.conservan === 1 ? "persona ya tenía acceso y conserva el suyo" : "personas ya tenían acceso y conservan el suyo"}.</p> : null}</div>
              <div className="se-acciones">
                {hayYa ? (
                  <label className="campo"><span className="se-suave">Si una persona ya tiene acceso</span>
                    <select className="input input-sm" value={ya} disabled={ocupado} onChange={(e) => void revisar(e.target.value as "dejar" | "cambiar")}><option value="dejar">Dejar el que tiene</option><option value="cambiar">Cambiarlo por el nuevo</option></select></label>
                ) : null}
                {resumen.problemas.length ? <button type="button" className="btn btn-borde" onClick={bajarProblemas}><Download />Descargar filas</button> : null}
              </div>
            </div>
            {visibles.length ? (
              <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de filas para revisar"><table className="tbl tb">
                <thead><tr><th scope="col">Fila</th><th scope="col">Número de inscripción</th><th scope="col">Usuario</th><th scope="col">Qué pasa</th></tr></thead>
                <tbody>{visibles.slice(0, VISIBLES).map((p) => (
                  <tr key={p.fila}><td><span className="tb-et">Fila </span>{numero.format(p.fila)}</td><td><b>{p.numero || "(vacío)"}</b></td><td className="se-corta"><span className="tb-et">Usuario: </span>{p.usuario || "(vacío)"}</td><td>{p.motivo}</td></tr>
                ))}</tbody></table></div>
            ) : null}
            {visibles.length > VISIBLES ? <p className="se-nota">Se ven las primeras {VISIBLES} de {numero.format(visibles.length)}. Descarga las filas para verlas todas.</p> : null}
            <div className="se-pie se-pie-tabla">{atras}<button type="button" className="btn btn-primario" disabled={!resumen.correctas || ocupado} onClick={() => { setError(""); setPaso(4); }}>{ocupado ? giro : null}Continuar</button></div>
          </section>
        </>
      ) : null}

      {paso === 4 && resumen ? (
        <section className="caja se-caja se-angosta" aria-label="Confirmar los accesos">
          <h2 ref={titulo} tabIndex={-1} className="h-caja">Revisa y confirma</h2>
          {avisoError}
          <Datos filas={[["Archivo", archivo!.name], ["Personas que reciben acceso", numero.format(resumen.correctas)], ["Filas que no entran", numero.format(resumen.problemas.length)],
            ...(resumen.conservan ? [["Conservan el que tienen", numero.format(resumen.conservan)] as const] : []), ...(resumen.cambian ? [["Cambian el que tenían por el nuevo", numero.format(resumen.cambian)] as const] : []),
            ["Seguirán sin acceso", numero.format(resumen.seguiranSin)]]} />
          <div className="aviso-info"><Info /><span>Todavía no se avisa a nadie. Después de importar, envías a cada persona un correo con su usuario, su contraseña y el enlace.</span></div>
          <div className="se-pie">{atras}<button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void importar()}>{ocupado ? giro : <Check />}{ocupado ? "Importando…" : `Importar ${numero.format(resumen.correctas)} ${resumen.correctas === 1 ? "acceso" : "accesos"}`}</button></div>
        </section>
      ) : null}

      {paso === 5 && fin ? (
        <section className="caja se-caja se-angosta" aria-label="Accesos cargados">
          <h2 ref={titulo} tabIndex={-1} className="se-listo"><CircleCheck />Los accesos ya están cargados</h2>
          <Datos filas={[["Archivo", fin.archivo], ["Personas que recibieron acceso", numero.format(fin.personas)], ["Siguen sin acceso", numero.format(fin.seguiranSin)]]} />
          <div className="se-pie"><button type="button" className="btn btn-borde se-rojo" onClick={() => setDeshacer(true)}><Undo2 />Deshacer importación</button><Link className="btn btn-primario" href={RUTA}>Ver la lista y enviar el correo</Link></div>
          {deshacer ? <DeshacerCarga carga={fin} alCerrar={() => setDeshacer(false)} alTerminar={(t) => { setDeshacer(false); setDeshecho(t); }} /> : null}
        </section>
      ) : null}
    </>
  );
}

function Datos({ filas }: { filas: (readonly [string, string])[] }) {
  return <dl className="se-acceso">{filas.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}</dl>;
}
