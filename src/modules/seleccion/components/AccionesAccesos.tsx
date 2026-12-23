"use client";
// Botones de «Accesos»: descargar la lista, ir a subir el archivo y deshacer la última importación.
import { CircleCheck, Download, Info, LoaderCircle, Mail, TriangleAlert, Undo2, Upload, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { EXTRAS, EXTRAS_DEFECTO, NOMBRE_EXTRA, type Extra } from "../accesos/config";
import type { Carga } from "../accesos/service";
import type { Impedimento } from "../fase2/config";
import DeshacerCarga from "./DeshacerCarga";
import EnviarAccesos, { type MuestraCorreo } from "./EnviarAccesos";
import { bajarArchivo } from "./peticiones";

const numero = new Intl.NumberFormat("es", { useGrouping: "always" });
const personas = (n: number) => `${numero.format(n)} ${n === 1 ? "persona" : "personas"}`;

type Props = { sin: number; con: number; repetidas: number; comparten: number; configurada: boolean; descargada: boolean; ultima: Carga | null; correos: { faltan: number; impedimento: Impedimento | null; muestra: MuestraCorreo } };

export default function AccionesAccesos({ sin, con, repetidas, comparten, configurada, descargada, ultima, correos }: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [quienes, setQuienes] = useState<"sin" | "todas">("sin");
  const [extras, setExtras] = useState<Extra[]>([...EXTRAS_DEFECTO]);
  const [formato, setFormato] = useState("xlsx");
  const [bajando, setBajando] = useState(false);
  const [error, setError] = useState("");
  const [deshacer, setDeshacer] = useState(false);
  const [enviar, setEnviar] = useState(false);
  const [listo, setListo] = useState("");
  // Un solo botón destacado: el del paso que sigue.
  const sigue = !descargada ? "bajar" : correos.faltan ? "correo" : "subir";
  const clase = (paso: string) => (sigue === paso ? "btn btn-primario" : "btn btn-borde");
  const cuantas = quienes === "todas" ? sin + con : sin;

  function abrir() { setQuienes(con ? "sin" : "todas"); setError(""); setListo(""); setAbierto(true); }
  async function descargar() {
    setBajando(true);
    setError("");
    const mensaje = await bajarArchivo(`/api/admin/seleccion/accesos/lista?${new URLSearchParams({ quienes, formato, datos: extras.join(",") })}`, `fase-2-accesos.${formato}`);
    if (mensaje) setError(mensaje);
    else {
      setAbierto(false);
      setListo("Descargamos la lista. Llena Usuario, Contraseña y Enlace en ese mismo archivo y súbelo aquí.");
      router.refresh();
    }
    setBajando(false);
  }

  return (
    <>
      <div className="se-acciones">
        <button type="button" className={clase("bajar")} onClick={abrir}><Download />Descargar lista</button>
        {configurada ? <Link className={clase("subir")} href="/admin/seleccion/fase-2/subir"><Upload />Subir accesos</Link> : null}
        {correos.faltan ? <button type="button" className={clase("correo")} onClick={() => { setListo(""); setEnviar(true); }}><Mail />Enviar correo ({numero.format(correos.faltan)})</button> : null}
        {ultima ? <MenuAcciones etiqueta="Más acciones de los accesos" acciones={[...(con && !correos.faltan ? [{ texto: "Volver a enviar el correo", icono: <Mail />, hacer: () => { setListo(""); setEnviar(true); } }] : []), { texto: "Deshacer última importación", icono: <Undo2 />, peligro: true, hacer: () => { setListo(""); setDeshacer(true); } }]} /> : null}
      </div>
      {listo ? <div className="aviso-panel ok se-ancho" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{listo}</span></div></div> : null}
      {enviar ? <EnviarAccesos con={con} {...correos} alCerrar={() => { setEnviar(false); router.refresh(); }} /> : null}
      {deshacer && ultima ? <DeshacerCarga carga={ultima} alCerrar={() => setDeshacer(false)} alTerminar={(texto) => { setDeshacer(false); setListo(texto); router.refresh(); }} /> : null}

      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<h2>Descargar lista de la fase 2</h2>} etiquetaCerrar="Cerrar sin descargar" clase="cajon-lista"
        pie={<>
          <button type="button" className="btn btn-borde" onClick={() => setAbierto(false)}>Cancelar</button>
          <button type="button" className="btn btn-primario" disabled={bajando || !cuantas} onClick={() => void descargar()}>{bajando ? <LoaderCircle className="giro" /> : <Download />}{bajando ? "Preparando…" : `Descargar ${personas(cuantas)}`}</button>
        </>}>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        <fieldset className="se-campo">
          <legend>¿Quiénes?</legend>
          <div className="se-opciones">
            {([["sin", "Quienes todavía no tienen acceso", sin], ["todas", "Todas las personas de la fase 2", sin + con]] as const).map(([id, texto, n]) => (
              <label key={id} className={quienes === id ? "se-opcion elegida" : "se-opcion"}>
                <input type="radio" name="quienes" checked={quienes === id} onChange={() => setQuienes(id)} /><b>{texto}</b><span className="se-suave">{personas(n)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {repetidas ? <div className="se-fila"><span>No salen en la lista: marcadas como «Repetidas»</span><b>{numero.format(repetidas)}</b></div> : null}
        {comparten ? (
          <div className="aviso-info"><Users /><span><b>{personas(comparten)} {comparten === 1 ? "comparte" : "comparten"} correo con otra inscripción.</b> Cada una sale en su propia fila. Si la plataforma no acepta correos repetidos, búscalas con el filtro «Correo».</span></div>
        ) : null}
        <fieldset className="se-campo">
          <legend>Datos de cada persona</legend>
          <p className="ayuda">Siempre van el número de inscripción, los nombres, los apellidos y el correo. Marca solo lo que pida la plataforma.</p>
          <div className="se-datos">
            {EXTRAS.map((e) => (
              <label key={e}><input type="checkbox" checked={extras.includes(e)} onChange={() => setExtras((x) => (x.includes(e) ? x.filter((y) => y !== e) : [...x, e]))} />{NOMBRE_EXTRA[e]}</label>
            ))}
          </div>
        </fieldset>
        <label className="campo"><span className="lbl">Formato</span>
          <select className="input input-sm" value={formato} onChange={(e) => setFormato(e.target.value)}><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option></select></label>
        <div className="aviso-info"><Info /><span>El archivo trae tres columnas vacías: Usuario, Contraseña y Enlace. Llénalas y súbelo aquí mismo. La descarga queda registrada.</span></div>
      </Cajon>
    </>
  );
}
