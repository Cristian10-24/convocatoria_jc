"use client";
// «Envíos» (diseño aprobado, dic. 2026): qué correo sale a cada grupo de cada fase y cómo va.
import { ListChecks, Pencil, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { diaCorto, rango } from "@/shared/config/fases";
import { detalleGrupo, faseCorta, GRUPOS, NOMBRE_GRUPO, nombreGrupo, type Clave } from "@/shared/correos/plantillas";
import BarraFiltros, { type ValoresFiltros } from "@/shared/ui/panel/BarraFiltros";
import MenuAcciones, { type AccionMenu } from "@/shared/ui/panel/MenuAcciones";
import { ESTADO, ESTADOS, n } from "../reglas";
import type { FilaEnvio, GrupoFase } from "../service";
import { coincide } from "./buscar";
import "./correos.css";

export const rutaPreparar = (c: Clave) => `/admin/correos/preparar?envio=${c}`, rutaSeguir = (c: Clave) => `/admin/correos/envio/${c}`;
type Props = { fases: GrupoFase<FilaEnvio>[]; luego: { nombre: string; inicio?: string }[] };
export default function Envios({ fases, luego }: Props) {
  const router = useRouter(), [filtros, setFiltros] = useState<ValoresFiltros>({});
  const salio = (e: FilaEnvio) => e.lote !== null || e.cifras.enviados + e.cifras.fallidos > 0;
  const puede = (e: FilaEnvio) => e.estado !== "enviando" && e.estado !== "pausado" && (e.cifras.pendientes > 0 || !salio(e));
  const vistas = fases.map((f) => ({ ...f, filas: f.filas.filter((e) => (!filtros.fase || f.id === filtros.fase) && (!filtros.grupo || e.grupo === filtros.grupo) && (!filtros.estado || e.estado === filtros.estado) && (!filtros.fallos || e.cifras.fallidos > 0) && coincide(filtros.q, f.nombre, nombreGrupo(e.clave), detalleGrupo(e.clave), e.asunto)) })).filter((f) => f.filas.length);
  const cuenta = vistas.reduce((t, f) => t + f.filas.length, 0), todas = fases.flatMap((f) => f.filas);
  const sugerido = todas.find((e) => puede(e) && e.estado !== "por_confirmar") ?? todas.find(puede) ?? todas[0];
  const acciones = (e: FilaEnvio): AccionMenu[] => [
    ...(puede(e) ? [{ texto: "Preparar envío", icono: <Send />, hacer: () => router.push(rutaPreparar(e.clave)) }] : []),
    ...(salio(e) ? [{ texto: "Ver seguimiento", icono: <ListChecks />, hacer: () => router.push(rutaSeguir(e.clave)) }] : []),
  ];
  const cifra = (e: FilaEnvio, nombre: string, x: number, mal = false) => (
    <td className="co-num"><span className="tb-et">{nombre}: </span>{e.estado === "por_confirmar" ? "—" : mal && x ? <Link className="co-mal" href={rutaSeguir(e.clave)} aria-label={`Ver los ${n(x)} correos que no salieron de ${e.nombre}`}>{n(x)}</Link> : n(x)}</td>
  );
  return (
    <>
      <div className="t-cab"><div><h1>Correos</h1><p>Envía a cada grupo el correo de su fase. Los destinatarios salen de lo que se decidió en la fase.</p></div>
        {sugerido ? <Link className="btn btn-primario" href={rutaPreparar(sugerido.clave)}><Send />Preparar envío</Link> : null}</div>
      <BarraFiltros valores={filtros} alCambiar={setFiltros} cuenta={cuenta} unidad={["envío", "envíos"]} busca={{ nombre: "q", placeholder: "Fase, grupo o asunto" }} grupos={[{ titulo: "Envío", campos: [
        { nombre: "fase", etiqueta: "Fase", tipo: "lista", opciones: fases.map((f) => ({ id: f.id, nombre: f.nombre })) },
        { nombre: "grupo", etiqueta: "Grupo", tipo: "lista", opciones: GRUPOS.map((g) => ({ id: g, nombre: NOMBRE_GRUPO[g] })) },
        { nombre: "estado", etiqueta: "Estado", tipo: "lista", opciones: ESTADOS.map((e) => ({ id: e, nombre: ESTADO[e].nombre })) },
        { nombre: "fallos", etiqueta: "Problemas", tipo: "lista", opciones: [{ id: "si", nombre: "Con correos que no salieron" }] },
      ] }]} />
      <section className="caja tb-caja" aria-label="Envíos por fase">
        {cuenta ? <div className="tbl-marco" tabIndex={0} role="region" aria-label="Tabla de envíos"><table className="tbl tb">
          <thead><tr><th scope="col">Grupo</th><th scope="col" className="co-num">Total</th><th scope="col" className="co-num">Enviados</th><th scope="col" className="co-num">No salieron</th><th scope="col" className="co-num">Pendientes</th><th scope="col">Estado</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
          {vistas.map((f) => (
            <tbody key={f.id}>
              <tr className="co-fase"><th scope="rowgroup" colSpan={7}>{f.nombre}<span>{rango(f)}</span></th></tr>
              {f.filas.map((e) => (
                <tr key={e.clave}>
                  <td className="tb-pri"><Link className="enlace-fila" href={salio(e) ? rutaSeguir(e.clave) : rutaPreparar(e.clave)}><b>{nombreGrupo(e.clave)}</b></Link><div className="sub-celda">{e.asunto}</div></td>
                  {cifra(e, "Total", e.cifras.total)}{cifra(e, "Enviados", e.cifras.enviados)}{cifra(e, "No salieron", e.cifras.fallidos, true)}{cifra(e, "Pendientes", e.cifras.pendientes)}
                  <td><span className={ESTADO[e.estado].clase}>{ESTADO[e.estado].nombre}</span>{e.estado === "enviado" && e.cifras.pendientes ? <div className="sub-celda">Faltan {n(e.cifras.pendientes)}</div> : null}</td>
                  <td className="tb-fin"><span className="co-acciones"><Link className="btn-ico" href={`/admin/correos/plantillas?editar=${e.clave}`} aria-label={`Editar la plantilla de ${e.nombre}`} title="Editar la plantilla"><Pencil /></Link>{acciones(e).length ? <MenuAcciones etiqueta={`Más acciones de ${e.nombre}`} acciones={acciones(e)} /> : <span className="co-hueco" />}</span></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table></div> : <p className="tb-vacio">Ningún envío coincide. Prueba con otra palabra o quita los filtros.</p>}
        {luego.length ? <p className="co-luego">Más adelante: {luego.map((f) => `${faseCorta(f)}${f.inicio ? ` (${diaCorto(f.inicio)})` : ""}`).join(", ")}. Sus envíos aparecen aquí cuando empiece cada una.</p> : null}
      </section>
    </>
  );
}
