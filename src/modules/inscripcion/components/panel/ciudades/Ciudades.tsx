"use client";
// Pantalla «Ciudades» (diseño aprobado, dic. 2026): las sedes que cada persona puede elegir en el formulario de su país, con sus
// ciudades cercanas. Lo que se guarda aquí llega al formulario en unos segundos.
import { CircleCheck, Eye, EyeOff, Pencil, Plus, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import BarraFiltros, { type GrupoFiltros, type ValoresFiltros } from "@/shared/ui/panel/BarraFiltros";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import { sinTildes, type AccionCiudad, type ErroresCiudad } from "../../../ciudades/modelo";
import type { FilaCiudad, VistaCiudades } from "../../../ciudades/service";
import { ORDEN_PAISES } from "../../../formulario/modelo";
import EditorCiudad, { ciudadNueva, type EdicionCiudad } from "./EditorCiudad";

type Respuesta = { status: number; aviso?: string; mensaje?: string; errores?: ErroresCiudad };
async function enviar(version: number, cambio: AccionCiudad): Promise<Respuesta> {
  try {
    const res = await fetch("/api/admin/ciudades", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version, cambio }), credentials: "same-origin" });
    return { ...((await res.json().catch(() => ({}))) as Omit<Respuesta, "status">), status: res.status };
  } catch {
    return { status: 0 };
  }
}
const SIN_CONEXION = "No pudimos guardar el cambio. Revisa tu conexión e inténtalo otra vez.";
const numero = new Intl.NumberFormat("es", { useGrouping: "always" });
const FILTROS: GrupoFiltros[] = [{ titulo: "Ciudad", campos: [
  { nombre: "pais", etiqueta: "País", tipo: "lista", opciones: ORDEN_PAISES.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) },
  { nombre: "estado", etiqueta: "Estado", tipo: "lista", opciones: [{ id: "si", nombre: "Activa" }, { id: "no", nombre: "Inactiva" }] },
] }];

export default function Ciudades({ vista }: { vista: VistaCiudades }) {
  const router = useRouter();
  const [filtros, setFiltros] = useState<ValoresFiltros>({});
  const [edicion, setEdicion] = useState<EdicionCiudad | null>(null);
  const [dialogo, setDialogo] = useState<{ que: "desactivar" | "eliminar"; c: FilaCiudad } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [errores, setErrores] = useState<ErroresCiudad>({});
  const limpiar = () => { setAviso(""); setError(""); setErrores({}); };
  const q = sinTildes(filtros.q ?? "");
  const visibles = vista.filas.filter((c) => (!filtros.pais || c.pais === filtros.pais) && (!filtros.estado || (filtros.estado === "si") === c.activa) && (!q || sinTildes([c.nombre, ...c.cercanas].join(" ")).includes(q)));

  async function hacer(cambio: AccionCiudad) {
    setOcupado(true);
    limpiar();
    const r = await enviar(vista.version, cambio);
    setOcupado(false);
    if (r.status === 200) { setEdicion(null); setDialogo(null); setAviso(r.aviso ?? ""); router.refresh(); return; }
    setError(r.mensaje ?? (r.status === 401 ? "Tu sesión terminó. Vuelve a entrar." : SIN_CONEXION));
    setErrores(r.errores ?? {});
    // Otra persona guardó antes: se trae lo último, sin cerrar lo que se está escribiendo.
    if (r.status === 409) { setDialogo(null); router.refresh(); }
  }

  return (
    <>
      <div className="t-cab">
        <div><h1>Ciudades</h1><p>Las sedes que cada persona puede elegir en el formulario de su país.</p></div>
        <button type="button" className="btn btn-primario" onClick={() => { limpiar(); setEdicion(ciudadNueva(ORDEN_PAISES.find((p) => p === filtros.pais) ?? "col")); }}><Plus />Agregar ciudad</button>
      </div>
      {aviso ? <div className="aviso-panel ok" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{aviso}</span></div><button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={() => setAviso("")}><X /></button></div> : null}
      {error && !edicion && !dialogo ? <div className="aviso-err" role="alert"><TriangleAlert /><span>{error}</span></div> : null}
      <BarraFiltros grupos={FILTROS} valores={filtros} alCambiar={setFiltros} busca={{ nombre: "q", placeholder: "Ciudad o ciudad cercana" }} cuenta={visibles.length} unidad={["ciudad", "ciudades"]} />
      <section className="caja tb-caja" aria-label="Lista de ciudades">
        {!visibles.length ? (
          <div className="estado"><Search /><h2 className="h-caja">Nada coincide con tu búsqueda</h2><p className="t-vacio">Prueba con menos filtros o con otra palabra.</p><button type="button" className="btn btn-borde" onClick={() => setFiltros({})}>Limpiar todo</button></div>
        ) : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de ciudades">
            <table className="tbl tb">
              <thead><tr><th scope="col">Ciudad</th><th scope="col">País</th><th scope="col">Ciudades cercanas</th><th scope="col">Estado</th><th scope="col" className="num">Inscritos</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
              <tbody>{visibles.map((c) => (
                <tr key={c.id}>
                  <td className="tb-pri"><b>{c.nombre}</b></td>
                  <td>{NOMBRE_PAIS[c.pais]}</td>
                  <td style={{ whiteSpace: "normal" }}><span className="tb-et">Cercanas: </span>{c.cercanas.join(", ") || "Ninguna"}</td>
                  <td><span className={c.activa ? "chip c-si" : "chip c-no"}>{c.activa ? "Activa" : "Inactiva"}</span></td>
                  <td className="num"><span className="tb-et">Inscritos: </span>{numero.format(c.inscritos)}</td>
                  <td className="tb-fin"><span style={{ display: "inline-flex" }}>
                    <button type="button" className="btn-ico" aria-label={`Editar ${c.nombre}`} title="Editar" onClick={() => { limpiar(); setEdicion({ id: c.id, pais: c.pais, nombre: c.nombre, cercanas: c.cercanas.join(", "), activa: c.activa, inscritos: c.inscritos }); }}><Pencil /></button>
                    <MenuAcciones etiqueta={`Más acciones de ${c.nombre}`} acciones={[
                      c.activa ? { texto: "Desactivar", icono: <EyeOff />, peligro: true, hacer: () => { limpiar(); setDialogo({ que: "desactivar", c }); } }
                        : { texto: "Activar", icono: <Eye />, hacer: () => void hacer({ accion: "estado", id: c.id, activa: true }) },
                      ...(c.enUso ? [] : [{ texto: "Eliminar", icono: <Trash2 />, peligro: true, hacer: () => { limpiar(); setDialogo({ que: "eliminar", c }); } }]),
                    ]} /></span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      {edicion ? <EditorCiudad key={edicion.id ?? "nueva"} inicial={edicion} ocupado={ocupado} error={error} errores={errores} alCerrar={() => { setEdicion(null); limpiar(); }}
        alGuardar={(e) => void hacer({ accion: "guardar", id: e.id, pais: e.pais, nombre: e.nombre, cercanas: e.cercanas, activa: e.activa })} /> : null}
      {dialogo?.que === "desactivar" ? <Confirmacion titulo={`¿Desactivar ${dialogo.c.nombre}?`} peligro boton="Desactivar" icono={<EyeOff />} ocupado={ocupado} error={error || undefined}
        texto={`Nadie nuevo podrá elegirla. ${dialogo.c.inscritos ? `${dialogo.c.inscritos === 1 ? "La persona inscrita conserva" : `Las ${numero.format(dialogo.c.inscritos)} personas inscritas conservan`} su ciudad` : "Todavía no tiene inscritos"}, y quien ya la había elegido puede terminar.`}
        alConfirmar={() => void hacer({ accion: "estado", id: dialogo.c.id, activa: false })} alCerrar={() => { setDialogo(null); limpiar(); }} /> : null}
      {dialogo?.que === "eliminar" ? <Confirmacion titulo={`¿Eliminar ${dialogo.c.nombre}?`} peligro boton="Eliminar ciudad" icono={<Trash2 />} ocupado={ocupado} error={error || undefined}
        texto="No tiene inscritos. Esta acción no se puede deshacer. Si solo quieres ocultarla, desactívala."
        alConfirmar={() => void hacer({ accion: "eliminar", id: dialogo.c.id })} alCerrar={() => { setDialogo(null); limpiar(); }} /> : null}
    </>
  );
}
