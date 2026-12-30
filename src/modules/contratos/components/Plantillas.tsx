"use client";
// Los enlaces de las plantillas de ZapSign, y los documentos que no se pudo saber de quién son.
import { ExternalLink, FileText, Info, Link as Cadena, LoaderCircle, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import { cuantas, EDADES, nombrePlantilla, ZAPSIGN_WEB, type Edad, type Plantilla } from "../config";
import { useCambio } from "./peticiones";
import { Copiar, Fallo, Pie } from "./Piezas";

type Ciudad = { id: string; pais: PaisSlug; nombre: string };
type Props = { plantillas: Plantilla[]; revision: number; paises: PaisSlug[]; ciudades: Ciudad[]; administra: boolean; /** Otro texto para el botón que las abre. */ texto?: string };
type Edita = { nueva: boolean; pais: PaisSlug; edad: Edad; lugar: string; url: string };
const larga = (p: { edad: Edad }, ciudad?: string) => { const m = p.edad === "men" ? "menores de edad" : "mayores de edad"; return ciudad ? `${ciudad}, ${m}` : m[0]!.toUpperCase() + m.slice(1); };
export function Plantillas(p: Props) {
  const [abre, setAbre] = useState(false);
  return <><button type="button" className="btn btn-borde" onClick={() => setAbre(true)}>{p.texto ? null : <FileText />}{p.texto ?? "Plantillas"}</button>{abre ? <Panel {...p} cerrar={() => setAbre(false)} /> : null}</>;
}
function Panel({ plantillas, revision, paises, ciudades, administra, cerrar }: Props & { cerrar: () => void }) {
  const [edita, setEdita] = useState<Edita | null>(null), nombre = (id: string) => ciudades.find((c) => c.id === id)?.nombre;
  if (edita) return <Editar key="editar" e={edita} revision={revision} paises={paises} ciudades={ciudades} cerrar={() => setEdita(null)} />;
  return (
    <Cajon key="lista" abierto alCerrar={cerrar} etiquetaCerrar="Cerrar" titulo={<><h2>Plantillas de ZapSign</h2><p className="kt-suave">El enlace cambia según el país, la edad y a veces la ciudad.</p></>}
      pie={<><button type="button" className="btn btn-borde" onClick={cerrar}>Cerrar</button>{administra ? <button type="button" className="btn btn-primario" onClick={() => setEdita({ nueva: true, pais: paises[0]!, edad: "men", lugar: "", url: "" })}><Plus />Agregar plantilla</button> : null}</>}>
      {paises.map((pais) => {
        const l = [...EDADES.map((edad) => plantillas.find((x) => x.pais === pais && x.edad === edad && !x.lugar) ?? { pais, edad, lugar: "", url: "" }), ...plantillas.filter((x) => x.pais === pais && x.lugar).sort((a, b) => (nombre(a.lugar) ?? "").localeCompare(nombre(b.lugar) ?? "", "es") || a.edad.localeCompare(b.edad))];
        return <section key={pais} aria-label={NOMBRE_PAIS[pais]}><div className="kt-ciudad"><Bandera pais={pais} /><h3 className="kt-h3">{NOMBRE_PAIS[pais]}</h3></div><ul className="kt-plantillas">{l.map((x) => { const n = nombrePlantilla(x, nombre(x.lugar)); return (
          <li key={`${x.edad}${x.lugar}`}><div className="kt-crece"><b>{larga(x, nombre(x.lugar))}</b>{x.url ? <span className="kt-suave kt-largo">{x.url.replace("https://", "")}</span> : <span className="kt-ambar">Falta el enlace</span>}</div>
            <div className="kt-acc">{x.url ? <Copiar corto url={x.url} nombre={n} /> : null}{administra ? <button type="button" className="btn-ico" aria-label={`Cambiar el enlace de ${n}`} title="Cambiar" onClick={() => setEdita({ ...x, nueva: false })}><Pencil /></button> : null}</div></li>); })}</ul></section>;
      })}
      <div className="aviso-info"><Info /><div><b>Cada plantilla debe pedir el documento del participante</b><div>Con ese dato el panel reconoce de quién es cada contrato, porque cada persona llena los suyos.</div></div></div>
    </Cajon>
  );
}
function Editar({ e, revision, paises, ciudades, cerrar }: { e: Edita; revision: number; paises: PaisSlug[]; ciudades: Ciudad[]; cerrar: () => void }) {
  const [v, setV] = useState(e), { ocupado, error, setError, guardar } = useCambio(), pon = (x: Partial<Edita>) => { setError(""); setV({ ...v, ...x }); }, { pais, edad, lugar } = v;
  return (
    <Cajon abierto alCerrar={cerrar} etiquetaCerrar="Cerrar sin guardar" titulo={<h2>{e.nueva ? "Agregar plantilla" : "Cambiar plantilla"}</h2>} pie={<Pie cancelar={cerrar} ocupado={ocupado} bloqueado={!v.url.trim()} texto="Guardar" icono={<Save />} guardar={() => void guardar({ accion: "plantilla", revision, valor: { pais, edad, lugar, url: v.url.trim() } }, cerrar)} />}>
      {e.nueva ? <>
        <label className="campo"><span className="lbl">País</span><select className="input" value={pais} onChange={(x) => pon({ pais: x.target.value as PaisSlug, lugar: "" })}>{paises.map((p) => <option key={p} value={p}>{NOMBRE_PAIS[p]}</option>)}</select></label>
        <label className="campo"><span className="lbl">Edad</span><select className="input" value={edad} onChange={(x) => pon({ edad: x.target.value as Edad })}><option value="men">Menores de edad</option><option value="may">Mayores de edad</option></select></label>
        <label className="campo"><span className="lbl">Ciudad</span><select className="input" value={lugar} onChange={(x) => pon({ lugar: x.target.value })}><option value="">Todas las del país</option>{ciudades.filter((c) => c.pais === pais).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
      </> : <b>{nombrePlantilla(v, ciudades.find((c) => c.id === lugar)?.nombre)}</b>}
      <label className="campo"><span className="lbl">Enlace de la plantilla</span><input className="input" type="url" placeholder="https://" maxLength={500} value={v.url} aria-invalid={Boolean(error)} onChange={(x) => pon({ url: x.target.value })} /></label>
      <Fallo texto={error} />
      <p className="kt-p">Si una ciudad tiene su propia plantilla, se usa esa en vez de la del país.</p>
      {!e.nueva && lugar ? <div><button type="button" className="btn btn-borde kt-quita" disabled={ocupado} onClick={() => void guardar({ accion: "quitarPlantilla", revision, pais, edad, lugar }, cerrar)}><Trash2 />Quitar esta plantilla</button></div> : null}
    </Cajon>
  );
}

export type VistaRaro = { token: string; nombre: string; motivo: string; detalle: string; sugerida: string };
export function Raros({ raros, personas }: { raros: VistaRaro[]; personas: { id: string; nombre: string }[] }) {
  const [abre, setAbre] = useState(false), [el, setEl] = useState<Record<string, string>>({}), { ocupado, error, guardar } = useCambio();
  return <><button type="button" className="btn btn-borde" onClick={() => setAbre(true)}>Ver documentos</button>
    {abre ? <Cajon abierto alCerrar={() => setAbre(false)} etiquetaCerrar="Cerrar" titulo={<h2>{cuantas(raros.length, "documento de ZapSign sin reconocer", "documentos de ZapSign sin reconocer")}</h2>}
      pie={<><button type="button" className="btn btn-borde" onClick={() => setAbre(false)}>Cerrar</button><a className="btn btn-primario" href={ZAPSIGN_WEB} target="_blank" rel="noopener"><ExternalLink />Abrir ZapSign</a></>}>
      <p className="kt-p">El documento que escribieron en ZapSign no coincide con ninguna persona con cupo. Elige de quién es cada contrato.</p><Fallo texto={error} />
      {raros.map((r) => { const id = el[r.token] ?? r.sugerida; return (
        <section key={r.token} className="kt-recibe" aria-label={r.nombre}><b>{r.nombre}</b><span>{r.motivo}</span><span className="kt-suave">{r.detalle}</span>
          <label className="campo"><span className="lbl">Es el contrato de</span><select className="input" value={id} onChange={(e) => setEl({ ...el, [r.token]: e.target.value })}><option value="">Elige una persona</option>{personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
          {r.sugerida && id === r.sugerida ? <span className="kt-suave">Tiene el mismo nombre. Confírmalo antes de unir.</span> : null}
          <div><button type="button" className="btn btn-borde" disabled={!id || ocupado} onClick={() => void guardar({ accion: "unir", token: r.token, id }, () => { if (raros.length === 1) setAbre(false); })}>{ocupado ? <LoaderCircle className="giro" /> : <Cadena />}Unir</button></div></section>); })}
    </Cajon> : null}</>;
}
