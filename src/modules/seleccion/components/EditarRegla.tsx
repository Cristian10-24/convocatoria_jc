"use client";
// Panel para definir quiénes pasan a entrevista: puntaje mínimo, si las respuestas deben cumplir, y lo de cada ciudad.
import { LoaderCircle, Pencil, Save, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NOMBRE_PAIS, PAISES } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import Cajon from "@/shared/ui/panel/Cajon";
import type { Regla } from "../fase2/regla";
import type { Lugar } from "../tipos";
import { enviarJson } from "./peticiones";

type Props = { revision: number; regla: Regla | null; estimado: Record<string, number>; lugares: Lugar[] };
const textos = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
const numeros = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]));
const digitos = (t: string, largo: number) => t.replace(/\D/g, "").slice(0, largo);

export default function EditarRegla({ revision, regla, estimado, lugares }: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [minimo, setMinimo] = useState("");
  const [cumplir, setCumplir] = useState(true);
  const [ciudades, setCiudades] = useState<Record<string, string>>({});
  const [personas, setPersonas] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  function abrir() {
    setMinimo(regla ? String(regla.minimo) : "");
    setCumplir(regla?.cumplir ?? true);
    setCiudades(textos(regla?.ciudades ?? {}));
    setPersonas(textos(estimado));
    setError("");
    setAbierto(true);
  }
  // Al guardar, la página trae la revisión nueva y este componente empieza de cero, cerrado.
  async function guardar() {
    if (minimo === "") return setError("Escribe el puntaje mínimo de la prueba. Con 0 basta haberla hecho.");
    if ([minimo, ...Object.values(ciudades)].some((x) => Number(x) > 100)) return setError("Los puntajes van de 0 a 100.");
    setOcupado(true);
    setError("");
    const mensaje = await enviarJson("/api/admin/seleccion/fase-2/regla", "PUT", { revision, regla: { minimo: Number(minimo), cumplir, ciudades: numeros(ciudades) }, estimado: numeros(personas) });
    if (mensaje) { setError(mensaje); setOcupado(false); } else router.refresh();
  }
  return (
    <>
      {regla ? <button type="button" className="btn-ico f1-edita" aria-label="Editar quiénes pasan" title="Editar quiénes pasan" onClick={abrir}><Pencil /></button>
        : <button type="button" className="btn btn-borde f1-edita" onClick={abrir}><Pencil />Definir</button>}
      <Cajon abierto={abierto} alCerrar={() => setAbierto(false)} titulo={<h2>Quiénes pasan a entrevista</h2>} etiquetaCerrar="Cerrar sin guardar" clase="cajon-lista"
        pie={<><button type="button" className="btn btn-borde" disabled={ocupado} onClick={() => setAbierto(false)}>Cancelar</button><button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => void guardar()}>{ocupado ? <LoaderCircle className="giro" /> : <Save />}Guardar</button></>}>
        {error ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
        <label className="campo"><span className="lbl">Puntaje mínimo en la prueba</span>
          <input className="input input-sm f1-numero" inputMode="numeric" value={minimo} onChange={(e) => { setMinimo(digitos(e.target.value, 3)); setError(""); }} />
          <span className="ayuda">De 0 a 100. También hay que haber respondido las dos preguntas.</span></label>
        <label className="f2-casilla"><input type="checkbox" checked={cumplir} onChange={(e) => setCumplir(e.target.checked)} />
          <span><b>Las respuestas deben cumplir</b><span className="ayuda">Quien tenga «No cumple» no pasa, y para confirmar hay que revisar las que falten. Si lo apagas, basta con haber respondido las dos preguntas.</span></span></label>
        <section aria-label="Por ciudad"><h3 className="se-h3">Por ciudad <span className="opcional">(opcional)</span></h3>
          <p className="ayuda">Puedes poner otro mínimo en una ciudad. El estimado solo sirve para comparar: nadie sale por superarlo.</p>
          <div className="f2-ciudad titulos" aria-hidden="true"><span>Ciudad</span><span>Mínimo</span><span>Estimado</span></div>
          {PAISES.filter((p) => lugares.some((l) => l.pais === p)).map((p) => (
            <fieldset key={p} className="f2-ciudades"><legend><Bandera pais={p} />{NOMBRE_PAIS[p]}</legend>
              {lugares.filter((l) => l.pais === p).map((l) => (
                <div key={l.id} className="f2-ciudad"><span>{l.nombre}</span>
                  <input className="input input-sm" inputMode="numeric" placeholder={minimo} aria-label={`Puntaje mínimo en ${l.nombre}, ${NOMBRE_PAIS[p]}`} value={ciudades[l.id] ?? ""} onChange={(e) => { setCiudades({ ...ciudades, [l.id]: digitos(e.target.value, 3) }); setError(""); }} />
                  <input className="input input-sm" inputMode="numeric" aria-label={`Estimado de personas en ${l.nombre}, ${NOMBRE_PAIS[p]}`} value={personas[l.id] ?? ""} onChange={(e) => setPersonas({ ...personas, [l.id]: digitos(e.target.value, 5) })} /></div>
              ))}</fieldset>
          ))}</section>
      </Cajon>
    </>
  );
}
