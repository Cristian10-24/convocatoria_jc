"use client";
// Descargar las respuestas para analizarlas por fuera. Por defecto van sin ningún dato personal.
import { CircleCheck, Download, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Cajon from "@/shared/ui/panel/Cajon";
import { cuantas, formatoNumero } from "../fase1/config";
import { DATOS_PERSONA, NOMBRE_DATO_PERSONA, type DatoPersona } from "../fase2/config";
import { bajarArchivo } from "./peticiones";

export default function DescargarRespuestas({ porRevisar, todas, principal }: { porRevisar: number; todas: number; principal: boolean }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [cuales, setCuales] = useState<"por" | "todas">("por");
  const [datos, setDatos] = useState<DatoPersona[]>([]);
  const [formato, setFormato] = useState("xlsx");
  const [bajando, setBajando] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);
  const cuenta = cuales === "por" ? porRevisar : todas;
  // Cada vez empieza sin datos personales: agregarlos es una decisión de cada descarga.
  function abrir() { setCuales(porRevisar ? "por" : "todas"); setDatos([]); setError(""); setListo(false); setAbierto(true); }
  async function descargar() {
    setBajando(true);
    setError("");
    const mensaje = await bajarArchivo(`/api/admin/seleccion/fase-2/respuestas?${new URLSearchParams({ cuales, formato, datos: datos.join(",") })}`, `fase-2-respuestas.${formato}`);
    setBajando(false);
    if (mensaje) return setError(mensaje);
    setAbierto(false);
    setListo(true);
    router.refresh();
  }
  return (
    <>
      <button type="button" className={principal ? "btn btn-primario" : "btn btn-borde"} onClick={abrir}><Download />Descargar respuestas</button>
      {listo ? <div className="aviso-panel ok f1-ancho" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>Descargamos las respuestas. Escribe Sí o No en la columna Cumple de ese mismo archivo y súbelo aquí.</span></div></div> : null}
      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<h2>Descargar respuestas</h2>} etiquetaCerrar="Cerrar sin descargar" clase="cajon-lista"
        pie={<><button type="button" className="btn btn-borde" onClick={() => setAbierto(false)}>Cancelar</button>
          <button type="button" className="btn btn-primario" disabled={bajando || !cuenta} onClick={() => void descargar()}>{bajando ? <LoaderCircle className="giro" /> : <Download />}{bajando ? "Preparando…" : `Descargar las de ${cuantas(cuenta)}`}</button></>}>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        <fieldset className="se-campo"><legend>¿Cuáles?</legend><div className="se-opciones">
          {([["por", "Respuestas sin revisar", porRevisar], ["todas", "Todas las que han respondido", todas]] as const).map(([id, texto, c]) => (
            <label key={id} className={cuales === id ? "se-opcion elegida" : "se-opcion"}><input type="radio" name="cuales" checked={cuales === id} onChange={() => setCuales(id)} /><b>{texto}</b><span className="se-suave">{formatoNumero.format(c)}</span></label>
          ))}</div></fieldset>
        <section><h3 className="se-h3">Qué trae el archivo</h3><p className="se-p">El número de inscripción, las dos respuestas y dos columnas vacías: Cumple (sí o no) y Motivo (opcional).</p></section>
        <fieldset className="se-campo"><legend>Agregar datos de la persona</legend>
          <p className="ayuda">No hacen falta para el análisis. El número de inscripción basta para volver a subirlo.</p>
          <div className="se-datos">{DATOS_PERSONA.map((d) => <label key={d}><input type="checkbox" checked={datos.includes(d)} onChange={() => setDatos((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))} />{NOMBRE_DATO_PERSONA[d]}</label>)}</div></fieldset>
        {datos.includes("nombre") ? <div className="d-alerta" role="note"><TriangleAlert /><div><b>Vas a compartir nombres con otra herramienta</b><p className="se-p">Muchas de estas personas son menores de edad. Descárgalo sin nombres si lo vas a analizar con IA.</p></div></div> : null}
        <label className="campo"><span className="lbl">Formato</span><select className="input input-sm" value={formato} onChange={(e) => setFormato(e.target.value)}><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option></select></label>
        <div className="aviso-info"><Info /><span>Alguien pudo escribir su nombre o su teléfono dentro de una respuesta. Revísalo antes de usar una herramienta externa. La descarga queda registrada.</span></div>
      </Cajon>
    </>
  );
}
