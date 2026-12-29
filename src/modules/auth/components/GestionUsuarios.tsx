"use client";
// Pantalla de usuarios (solo admin; rediseño del panel, dic. 2026): lista con búsqueda y filtros, y un panel lateral
// para crear o editar. Las reglas (no quitarse el propio admin, dejar siempre un admin activo, países obligatorios
// para Coordinación y Consulta) se aplican en el servidor; aquí solo se muestran sus mensajes.
import { CircleAlert, CircleCheck, Copy, Pencil, Search, UserPlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NOMBRE_PAIS, PAISES } from "@/shared/config/paises";
import BarraFiltros, { type GrupoFiltros, type ValoresFiltros } from "@/shared/ui/panel/BarraFiltros";
import { conPaises, NOMBRE_ROL, ROLES } from "../config/roles";
import type { VistaUsuario } from "../service";
import ExigirSegundo from "./ExigirSegundo";
import EditorUsuario, { type AvisoUsuario } from "./EditorUsuario";
import "./usuarios.css";

const fecha = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Bogota" });
const iniciales = (nombre: string) => nombre.split(/\s+/).slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase();
const paisesDe = (u: VistaUsuario) => (conPaises(u.rol) ? u.paises.map((p) => NOMBRE_PAIS[p]).join(", ") || "Ninguno" : "Todos");
const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const GRUPOS: GrupoFiltros[] = [
  {
    titulo: "Acceso",
    campos: [
      { nombre: "rol", etiqueta: "Rol", tipo: "lista", opciones: ROLES.map((r) => ({ id: r, nombre: NOMBRE_ROL[r] })) },
      { nombre: "pais", etiqueta: "País", tipo: "lista", opciones: PAISES.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) },
      { nombre: "estado", etiqueta: "Estado", tipo: "lista", opciones: [{ id: "activo", nombre: "Activo" }, { id: "desactivado", nombre: "Desactivado" }] },
      { nombre: "segundo", etiqueta: "Segundo paso", tipo: "lista", opciones: [{ id: "si", nombre: "Activo" }, { id: "no", nombre: "Sin activar" }] },
    ],
  },
];

function filtrar(usuarios: VistaUsuario[], f: ValoresFiltros): VistaUsuario[] {
  const q = sinTildes(f.q?.trim() ?? "");
  return usuarios.filter((u) =>
    (!f.rol || u.rol === f.rol) &&
    (!f.pais || !conPaises(u.rol) || (u.paises as string[]).includes(f.pais)) &&
    (!f.estado || (f.estado === "activo") === u.activo) &&
    (!f.segundo || (f.segundo === "si") === !!u.segundoPaso) &&
    (!q || sinTildes(`${u.nombre} ${u.correo ?? u.usuario}`).includes(q)));
}

function Aviso({ aviso, cerrar }: { aviso: AvisoUsuario; cerrar: () => void }) {
  const [copiada, setCopiada] = useState(false);
  const bien = aviso.tipo === "ok";
  return (
    <div className={bien ? "aviso-panel ok" : "aviso-panel mal"} role={bien ? "status" : "alert"}>
      {bien ? <CircleCheck /> : <CircleAlert />}
      <div className="aviso-panel-texto">
        <span>{aviso.texto}</span>
        {aviso.clave ? (
          <span className="u-clave">
            <span>Contraseña temporal: <code>{aviso.clave}</code> Cópiala ahora, no se vuelve a mostrar.</span>
            <button type="button" className="btn btn-texto" onClick={() => navigator.clipboard?.writeText(aviso.clave!).then(() => setCopiada(true), () => {})}>
              <Copy />{copiada ? "Copiada" : "Copiar"}
            </button>
          </span>
        ) : null}
      </div>
      <button type="button" className="btn-ico" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={cerrar}><X /></button>
    </div>
  );
}

export default function GestionUsuarios({ usuarios, yo, obligatorio }: { usuarios: VistaUsuario[]; yo: string; obligatorio: boolean }) {
  const router = useRouter();
  const [aviso, setAviso] = useState<{ n: number; valor: AvisoUsuario } | null>(null);
  const [filtros, setFiltros] = useState<ValoresFiltros>({});
  /** Usuario que se edita, "nuevo" o nada. */
  const [editando, setEditando] = useState<VistaUsuario | "nuevo" | null>(null);
  const visibles = filtrar(usuarios, filtros);

  const abrir = (u: VistaUsuario | "nuevo") => { setAviso(null); setEditando(u); };
  const terminar = (valor: AvisoUsuario) => {
    setEditando(null);
    setAviso((a) => ({ n: (a?.n ?? 0) + 1, valor }));
    router.refresh();
  };

  return (
    <>
      <div className="t-cab">
        <div>
          <h1>Usuarios</h1>
          <p>Quién puede entrar al panel y qué ve cada persona.</p>
        </div>
        <button type="button" className="btn btn-primario" onClick={() => abrir("nuevo")}><UserPlus />Nuevo usuario</button>
      </div>

      {aviso ? <Aviso key={aviso.n} aviso={aviso.valor} cerrar={() => setAviso(null)} /> : null}

      <ExigirSegundo obligatorio={obligatorio} activos={usuarios.filter((u) => u.activo && u.segundoPaso).length} total={usuarios.filter((u) => u.activo).length}
        yoLoTengo={!!usuarios.find((u) => u.id === yo)?.segundoPaso} alTerminar={terminar} />

      <BarraFiltros grupos={GRUPOS} valores={filtros} alCambiar={setFiltros} busca={{ nombre: "q", placeholder: "Nombre o correo" }}
        cuenta={visibles.length} unidad={["usuario", "usuarios"]} />

      <section className="caja tb-caja" aria-label="Lista de usuarios">
        {visibles.length === 0 ? (
          <div className="estado">
            <Search />
            <h2 className="h-caja">Nada coincide con tu búsqueda</h2>
            <p className="t-vacio">Prueba con menos filtros o con otra palabra.</p>
            <button type="button" className="btn btn-borde" onClick={() => setFiltros({})}>Limpiar todo</button>
          </div>
        ) : (
          <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de usuarios">
            <table className="tbl tb">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Países que ve</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Último ingreso</th>
                  <th scope="col"><span className="solo-lector">Editar</span></th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((u) => (
                  <tr key={u.id}>
                    <td className="tb-pri">
                      <span className="u-quien">
                        <span className="u-ini" aria-hidden="true">{iniciales(u.nombre)}</span>
                        <span>
                          <b>{u.nombre}</b>{u.id === yo ? <span className="u-yo"> (tú)</span> : null}
                          <span className="sub-celda">{u.correo ?? `Usuario ${u.usuario}, sin correo`}</span>
                        </span>
                      </span>
                    </td>
                    <td>{NOMBRE_ROL[u.rol]}</td>
                    <td><span className="tb-et">Países: </span>{paisesDe(u)}</td>
                    <td>
                      <span className={u.activo ? "chip c-si" : "chip c-no"}>{u.activo ? "Activo" : "Desactivado"}</span>
                      {u.activo && u.debeCambiarClave ? <span className="sub-celda">contraseña temporal</span> : null}
                      {u.activo ? <span className="sub-celda">{u.segundoPaso ? "con segundo paso" : "sin segundo paso"}</span> : null}
                    </td>
                    <td><span className="tb-et">Último ingreso: </span>{u.ultimoIngreso ? fecha.format(new Date(u.ultimoIngreso)) : "Nunca ha entrado"}</td>
                    <td className="tb-fin">
                      <button type="button" className="btn btn-texto" aria-label={`Editar a ${u.nombre}`} onClick={() => abrir(u)}><Pencil /><span className="tb-largo">Editar</span></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editando ? <EditorUsuario key={editando === "nuevo" ? "nuevo" : editando.id} usuario={editando === "nuevo" ? null : editando} esYo={editando !== "nuevo" && editando.id === yo}
        alCerrar={() => setEditando(null)} alTerminar={terminar} /> : null}
    </>
  );
}
