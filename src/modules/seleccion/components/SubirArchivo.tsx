"use client";
// Asistente para traer los resultados de la prueba o las valoraciones de las respuestas: Archivo, Columnas, Revisar y
// Confirmar. El archivo se queda en el navegador y se envía en cada paso; el servidor lo vuelve a revisar completo al
// importar y rechaza si algo cambió desde la revisión.
import { ArrowLeft, Check, CircleCheck, Download, FileSpreadsheet, Info, LoaderCircle, TriangleAlert, Undo2, Upload, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { celdaCsv } from "@/shared/security/exportacion";
import { MAX_ARCHIVO } from "../accesos/config";
import { cuantas, formatoNumero } from "../fase1/config";
import { COLUMNAS, NOMBRE_FALLA, OPCIONES, TIPOS_FALLA, type RelacionArchivo, type RevisionArchivo, type TipoArchivo, type TipoFalla } from "../fase2/archivos";
import type { Leido } from "../fase2/subir";
import DeshacerCarga from "./DeshacerCarga";
import { guardarArchivo, textoError } from "./peticiones";

const PASOS = ["Archivo", "Columnas", "Revisar", "Confirmar"];
const NO_TRAE = "no";
const VISIBLES = 200;
const n = (x: number) => formatoNumero.format(x);

const TEXTO: Record<TipoArchivo, {
  subir: string; guia: string[]; valor: string; fallas: string; decidir: (n: number) => string; decidirAyuda: string; opcion: string; confirmar: string; boton: (n: number) => string; listo: string; ver: string; volver: string;
}> = {
  resultados: {
    subir: "Sube el archivo de la plataforma", guia: ["Descarga los resultados en la plataforma de la prueba.", "Revisa que cada fila tenga el número de inscripción, el documento o el usuario de la persona, y su puntaje.", "Súbelo aquí."],
    valor: "Puntaje", fallas: "Puedes seguir sin corregirlas, o arreglar el archivo y subirlo otra vez.", decidir: (x) => (x === 1 ? "1 persona está repetida en el archivo" : `${n(x)} personas están repetidas en el archivo`), decidirAyuda: "Elige cuál de sus resultados vale.", opcion: "Qué hacemos",
    confirmar: "Al importar, cada persona verá en su página que su prueba aparece como «Realizada». No verá el puntaje. Puedes deshacerlo mientras no confirmes la fase 2.",
    boton: (x) => `Importar ${n(x)} ${x === 1 ? "resultado" : "resultados"}`, listo: "Los resultados ya están en la fase 2", ver: "Ver seguimiento", volver: "/admin/seleccion/fase-2?vista=seguimiento",
  },
  valoraciones: {
    subir: "Sube el archivo con las valoraciones", guia: ["Descarga las respuestas en la pestaña Preguntas.", "Analízalas con IA, por fuera del panel.", "En ese mismo archivo, escribe Sí o No en la columna Cumple. El motivo es opcional.", "Súbelo aquí."],
    valor: "Cumple", fallas: "Estas filas no entran y esas personas siguen «Sin revisar». Puedes seguir y subir después solo las corregidas.",
    decidir: (x) => (x === 1 ? "1 persona ya fue revisada a mano y el archivo dice lo contrario" : `${n(x)} personas ya fueron revisadas a mano y el archivo dice lo contrario`), decidirAyuda: "Nada de lo que revisó el equipo cambia si no lo eliges aquí.", opcion: "Qué hacemos",
    confirmar: "Nadie sale ni pasa todavía. Las valoraciones se usan cuando simules y confirmes la fase 2.",
    boton: (x) => `Importar ${n(x)} ${x === 1 ? "valoración" : "valoraciones"}`, listo: "Las valoraciones ya están en la fase 2", ver: "Ver las preguntas", volver: "/admin/seleccion/fase-2?vista=preguntas",
  },
};
type Final = { id: string; archivo: string; personas: number; resumen: [string, string][] };

export default function SubirArchivo({ tipo, nota }: { tipo: TipoArchivo; nota: string }) {
  const T = TEXTO[tipo], campos = COLUMNAS[tipo];
  const [paso, setPaso] = useState(1);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [leido, setLeido] = useState<Leido | null>(null);
  const [eleccion, setEleccion] = useState<Record<string, string>>({});
  const [maximo, setMaximo] = useState("100");
  const [muestra, setMuestra] = useState<string[][] | null>(null);
  const [opcion, setOpcion] = useState(OPCIONES[tipo][0]!.id);
  const [porDecidir, setPorDecidir] = useState(0);
  const [r, setR] = useState<RevisionArchivo | null>(null);
  const [ver, setVer] = useState<TipoFalla | "">("");
  const [fin, setFin] = useState<Final | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [arrastra, setArrastra] = useState(false);
  const [deshacer, setDeshacer] = useState(false);
  const [deshecho, setDeshecho] = useState("");
  const entrada = useRef<HTMLInputElement>(null), titulo = useRef<HTMLHeadingElement>(null), primero = useRef(true), pedido = useRef(0);

  // Al cambiar de paso, el foco va al título del paso (y los lectores de pantalla lo anuncian).
  useEffect(() => {
    if (primero.current) primero.current = false;
    else titulo.current?.focus();
  }, [paso, deshecho]);

  const estado = (e: Record<string, string>) => {
    const usadas = campos.map((c) => e[c.id] ?? "").filter((x) => x !== "" && x !== NO_TRAE);
    return { repetida: new Set(usadas).size < usadas.length, falta: campos.some((c) => (e[c.id] ?? "") === "") };
  };
  const { repetida, falta } = estado(eleccion), maximoMal = tipo === "resultados" && !(Number(maximo) > 0);
  const relacionDe = (e: Record<string, string>, m: string): RelacionArchivo => ({ columnas: Object.fromEntries(campos.map((c) => [c.id, e[c.id] === NO_TRAE ? null : Number(e[c.id])])), ...(tipo === "resultados" ? { maximo: Number(m) } : {}) });

  async function pedir<D>(datos: Record<string, string>): Promise<{ datos: D } | { status: number; mensaje: string }> {
    const cuerpo = new FormData();
    for (const [k, v] of Object.entries(datos)) cuerpo.set(k, v);
    cuerpo.set("archivo", archivo!);
    try {
      const res = await fetch(`/api/admin/seleccion/fase-2/cargas/${tipo}`, { method: "POST", body: cuerpo, credentials: "same-origin" });
      const json = (await res.json().catch(() => ({}))) as D & { mensaje?: string };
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
    setR(null);
    setPorDecidir(0);
    setOpcion(OPCIONES[tipo][0]!.id);
  }
  async function leer() {
    setOcupado(true);
    setError("");
    const x = await pedir<Leido>({ paso: "leer" });
    setOcupado(false);
    if (!("datos" in x)) return setError(x.mensaje);
    setLeido(x.datos);
    setEleccion(Object.fromEntries(campos.map((c) => { const i = x.datos.sugerida[c.id] ?? -1; return [c.id, i >= 0 ? String(i) : c.opcional ? NO_TRAE : ""]; })));
    setMaximo("100");
    setMuestra(x.datos.muestra);
    setPaso(2);
  }
  async function cambiar(e: Record<string, string>, m = maximo) {
    const turno = ++pedido.current, s = estado(e);
    setEleccion(e);
    setMuestra(null);
    setError("");
    if (s.falta || s.repetida || (tipo === "resultados" && !(Number(m) > 0))) return;
    const x = await pedir<Leido>({ paso: "leer", relacion: JSON.stringify(relacionDe(e, m)) });
    // Solo vale la respuesta de la última elección.
    if ("datos" in x && turno === pedido.current) setMuestra(x.datos.muestra);
  }
  async function revisar(op = opcion) {
    setOcupado(true);
    setError("");
    const x = await pedir<RevisionArchivo>({ paso: "revisar", relacion: JSON.stringify(relacionDe(eleccion, maximo)), opcion: op });
    setOcupado(false);
    if (!("datos" in x)) return setError(x.mensaje);
    setOpcion(op);
    setR(x.datos);
    setPorDecidir((p) => Math.max(p, x.datos.porDecidir));
    setVer("");
    setPaso(3);
  }
  async function importar() {
    if (!r || ocupado) return;
    setOcupado(true);
    setError("");
    const x = await pedir<Omit<Final, "archivo">>({ paso: "importar", relacion: JSON.stringify(relacionDe(eleccion, maximo)), opcion, huella: r.huella });
    setOcupado(false);
    if ("datos" in x) {
      setFin({ ...x.datos, archivo: archivo!.name });
      return setPaso(5);
    }
    if (x.status !== 409 || x.mensaje.includes("confirmada")) return setError(x.mensaje);
    await revisar();
    setError("Algo cambió desde que revisaste el archivo y no importamos nada. Esta es la revisión actualizada.");
  }
  function bajarFallas() {
    if (!r) return;
    const filas = [["Fila", "Persona", T.valor, "Qué pasa", "Qué haremos"], ...r.fallas.map((p) => [p.fila, p.persona, p.valor, p.motivo, p.accion])];
    guardarArchivo(new Blob([`\uFEFF${filas.map((f) => f.map((c) => celdaCsv(c, ";")).join(";")).join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8" }), "filas-para-revisar.csv");
  }

  const giro = <LoaderCircle className="giro" />;
  const atras = <button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => { setError(""); setPaso(paso - 1); }}><ArrowLeft />Atrás</button>;
  const avisoError = error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null;
  const visibles = r?.fallas.filter((f) => !ver || f.tipo === ver) ?? [];

  if (deshecho) return (
    <section className="caja se-angosta"><h2 ref={titulo} tabIndex={-1} className="se-listo"><CircleCheck />{deshecho}</h2><div className="se-pie"><Link className="btn btn-primario" href={T.volver}>{T.ver}</Link></div></section>
  );
  return (
    <>
      <ol className="se-pasos" aria-label="Pasos para importar">
        {PASOS.map((t, i) => (
          <li key={t} className={paso === i + 1 ? "is-on" : paso > i + 1 ? "hecho" : undefined} aria-current={paso === i + 1 ? "step" : undefined}>
            <span aria-hidden="true">{paso > i + 1 ? <Check /> : i + 1}</span><span className="se-paso-t">{t}</span>{paso > i + 1 ? <span className="solo-lector"> (listo)</span> : null}
          </li>
        ))}
      </ol>

      {paso === 1 ? (
        <div className="se-dos">
          <section className="caja se-caja" aria-label="Subir el archivo">
            <h2 ref={titulo} tabIndex={-1} className="h-caja">{T.subir}</h2>
            {avisoError}
            <input ref={entrada} type="file" hidden accept=".xlsx,.csv" onChange={(e) => { elegir(e.target.files?.[0]); e.target.value = ""; }} />
            {archivo ? (
              <div className="se-archivo"><FileSpreadsheet /><div><b>{archivo.name}</b><span className="sub-celda">{n(Math.max(1, Math.round(archivo.size / 1024)))} KB</span></div>
                <button type="button" className="btn-ico" aria-label="Quitar el archivo" title="Quitar el archivo" disabled={ocupado} onClick={() => setArchivo(null)}><X /></button></div>
            ) : (
              <div className={arrastra ? "se-soltar is-on" : "se-soltar"} onDragOver={(e) => { e.preventDefault(); setArrastra(true); }} onDragLeave={() => setArrastra(false)} onDrop={(e) => { e.preventDefault(); setArrastra(false); elegir(e.dataTransfer.files[0]); }}>
                <FileSpreadsheet /><p>Arrastra el archivo aquí o elígelo en tu equipo.</p>
                <button type="button" className="btn btn-borde" onClick={() => entrada.current?.click()}><Upload />Elegir archivo</button>
                <p className="ayuda">Excel (.xlsx) o CSV (.csv), hasta 4 MB.</p>
              </div>
            )}
            <div className="se-pie"><Link className="btn btn-texto" href={T.volver}>Cancelar</Link>
              <button type="button" className="btn btn-primario" disabled={!archivo || ocupado} onClick={() => void leer()}>{ocupado ? giro : null}{ocupado ? "Leyendo…" : "Continuar"}</button></div>
          </section>
          <section className="caja se-caja" aria-label="Cómo se hace"><h2 className="h-caja">Cómo se hace</h2><ol className="se-guia">{T.guia.map((g) => <li key={g}>{g}</li>)}</ol><p className="ayuda">{nota}</p></section>
        </div>
      ) : null}

      {paso === 2 && leido ? (
        <section className="caja se-caja" aria-label="Relacionar columnas">
          <div><h2 ref={titulo} tabIndex={-1} className="h-caja">¿Qué trae cada columna?</h2><p className="ayuda">Las elegimos por el nombre. Revisa que estén bien. El archivo tiene {n(leido.filas)} filas con datos.</p></div>
          {avisoError}
          <div className="se-columnas">
            {campos.map((c) => (
              <label key={c.id} className="campo"><span className="lbl">{c.nombre}</span>
                <select className="input input-sm" value={eleccion[c.id] ?? ""} onChange={(e) => void cambiar({ ...eleccion, [c.id]: e.target.value })}>
                  <option value="" disabled>Elige una columna</option>
                  {leido.columnas.map((x, i) => <option key={i} value={i}>{x}</option>)}
                  {c.opcional ? <option value={NO_TRAE}>El archivo no lo trae</option> : null}
                </select></label>
            ))}
            {tipo === "resultados" ? (
              <label className="campo"><span className="lbl">Puntaje más alto posible</span>
                <input className="input input-sm" inputMode="numeric" value={maximo} aria-invalid={maximoMal} onChange={(e) => { const m = e.target.value.replace(/\D/g, "").slice(0, 5); setMaximo(m); void cambiar(eleccion, m); }} />
                {maximoMal ? <span className="err">Escribe un número mayor que 0.</span> : <span className="ayuda">Si no es 100, lo convertimos a una escala de 0 a 100.</span>}</label>
            ) : null}
          </div>
          {repetida ? <p className="err" role="alert">Cada dato debe salir de una columna distinta.</p> : null}
          {tipo === "valoraciones" ? <p className="ayuda">Leemos «Sí», «S», «1» y «Cumple» como «Cumple»; «No», «N», «0» y «No cumple» como «No cumple». Lo demás queda para que lo revises.</p> : null}
          {muestra ? (
            <div><h3 className="se-h3">Así se leen las primeras filas</h3>
              <div className="se-tabla"><div className="tbl-marco" tabIndex={0} role="region" aria-label="Primeras filas"><table className="tbl tb">
                <thead><tr>{campos.map((c) => <th key={c.id} scope="col">{c.nombre.split(/[:(]/)[0]!.trim()}</th>)}</tr></thead>
                <tbody>{muestra.map((f, i) => <tr key={i}>{campos.map((c, j) => <td key={c.id} className="se-corta"><span className="tb-et">{c.nombre.split(/[:(]/)[0]!.trim()}: </span>{f[j]}</td>)}</tr>)}</tbody></table></div></div></div>
          ) : null}
          <div className="se-pie">{atras}<button type="button" className="btn btn-primario" disabled={falta || repetida || maximoMal || ocupado} onClick={() => void revisar()}>{ocupado ? giro : null}{ocupado ? "Revisando…" : "Continuar"}</button></div>
        </section>
      ) : null}

      {paso === 3 && r ? (
        <>
          {avisoError}
          <div className="aviso-info"><Info /><span><b>Aún no se guarda nada.</b> Leímos {n(r.total)} filas de «{archivo?.name}».</span></div>
          <section className="caja se-cifras" aria-label="Resultado de la revisión">
            {r.cifras.map((c) => <div key={c.nombre} className="se-cifra"><span>{c.nombre}</span><b className={c.valor && c.color ? `se-${c.color}` : undefined}>{n(c.valor)}</b>{tipo === "valoraciones" ? <span className="sub-celda">Listas para importar</span> : null}</div>)}
            {TIPOS_FALLA.map((t) => {
              const c = r.fallas.filter((f) => f.tipo === t).length, nombre = NOMBRE_FALLA[tipo][t];
              return c ? <button key={t} type="button" className={ver === t ? "se-cifra is-on" : "se-cifra"} aria-pressed={ver === t} onClick={() => setVer(ver === t ? "" : t)}><span>{nombre}</span><b className="se-pend">{n(c)}</b><span className="sub-celda">{ver === t ? "Ver todas" : "Ver filas"}</span></button>
                : <div key={t} className="se-cifra"><span>{nombre}</span><b>0</b></div>;
            })}
          </section>
          {porDecidir ? (
            <section className="caja tb-caja" aria-label="Por decidir"><div className="se-cab">
              <div><h2 className="h-caja">{T.decidir(porDecidir)}</h2><p className="ayuda">{T.decidirAyuda}</p></div>
              <label className="campo"><span className="se-suave">{T.opcion}</span>
                <select className="input input-sm" value={opcion} disabled={ocupado} onChange={(e) => void revisar(e.target.value)}>{OPCIONES[tipo].map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}</select></label></div></section>
          ) : null}
          <section className="caja tb-caja" aria-label="Filas para revisar">
            <div className="se-cab"><div><h2 ref={titulo} tabIndex={-1} className="h-caja">{r.fallas.length ? (ver ? NOMBRE_FALLA[tipo][ver] : "Filas para revisar") : "Todas las filas están bien"}</h2>{r.fallas.length ? <p className="ayuda">{T.fallas}</p> : null}</div>
              {r.fallas.length ? <button type="button" className="btn btn-borde" onClick={bajarFallas}><Download />Descargar filas</button> : null}</div>
            {visibles.length ? (
              <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de filas para revisar"><table className="tbl tb">
                <thead><tr><th scope="col">Fila</th><th scope="col">Persona</th><th scope="col">{T.valor}</th><th scope="col">Qué pasa</th><th scope="col">Qué haremos</th></tr></thead>
                <tbody>{visibles.slice(0, VISIBLES).map((f, i) => <tr key={`${f.fila}-${i}`}><td><span className="tb-et">Fila </span>{n(f.fila)}</td><td className="se-corta"><b>{f.persona || "(vacío)"}</b></td><td className="se-corta"><span className="tb-et">{T.valor}: </span>{f.valor || "(vacío)"}</td><td>{f.motivo}</td><td>{f.accion}</td></tr>)}</tbody></table></div>
            ) : null}
            {visibles.length > VISIBLES ? <p className="se-nota">Se ven las primeras {VISIBLES} de {n(visibles.length)}. Descarga las filas para verlas todas.</p> : null}
            <div className="se-pie se-pie-tabla">{atras}<button type="button" className="btn btn-primario" disabled={!r.entran || ocupado} onClick={() => { setError(""); setPaso(4); }}>{ocupado ? giro : null}Continuar</button></div>
          </section>
        </>
      ) : null}

      {paso === 4 && r ? (
        <section className="caja se-caja se-angosta" aria-label="Confirmar la importación">
          <h2 ref={titulo} tabIndex={-1} className="h-caja">Revisa y confirma</h2>
          {avisoError}
          <Datos filas={[["Archivo", archivo!.name], ...r.resumen]} />
          <div className="aviso-info"><Info /><span>{T.confirmar}</span></div>
          <div className="se-pie">{atras}<button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void importar()}>{ocupado ? giro : <Check />}{ocupado ? "Importando…" : T.boton(r.entran)}</button></div>
        </section>
      ) : null}

      {paso === 5 && fin ? (
        <section className="caja se-caja se-angosta" aria-label="Importación lista">
          <h2 ref={titulo} tabIndex={-1} className="se-listo"><CircleCheck />{T.listo}</h2>
          <Datos filas={[["Archivo", fin.archivo], ["Personas", cuantas(fin.personas)], ...(tipo === "resultados" ? fin.resumen.slice(1) : fin.resumen)]} />
          <div className="se-pie"><button type="button" className="btn btn-borde se-rojo" onClick={() => setDeshacer(true)}><Undo2 />Deshacer importación</button><Link className="btn btn-primario" href={T.volver}>{T.ver}</Link></div>
          {deshacer ? <DeshacerCarga tipo={tipo} carga={fin} alCerrar={() => setDeshacer(false)} alTerminar={(t) => { setDeshacer(false); setDeshecho(t); }} /> : null}
        </section>
      ) : null}
    </>
  );
}

function Datos({ filas }: { filas: (readonly [string, string])[] }) {
  return <dl className="se-acceso">{filas.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
