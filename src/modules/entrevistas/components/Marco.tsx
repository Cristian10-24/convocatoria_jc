// Título, avisos y pestañas de las entrevistas.
import Link from "next/link";
import type { ReactNode } from "react";
import { cifra } from "../config";
import type { Vista } from "../filtros";
import Listo from "./Listo";
import { RUTA } from "./ruta";
import "./entrevistas.css";

export { RUTA };
export type Permisos = { organiza: boolean; configura: boolean; usuarios: boolean; exporta: boolean };
export function Pestanas({ lista, nombre }: { lista: { href: string; texto: string; activa: boolean; n?: number }[]; nombre: string }) {
  return <nav aria-label={nombre}><ul className="en-tabs">{lista.map((t) => <li key={t.href}><Link href={t.href} aria-current={t.activa ? "page" : undefined}>{t.texto}{t.n ? <span className="en-n">{cifra(t.n)}</span> : null}</Link></li>)}</ul></nav>;
}
export function Marco({ titulo = "Entrevistas", detalle = "Egresados en la mañana y estudiantes de colegio en la tarde, por ciudad. Hora de Bogotá.", activa, pendientes = 0, acciones, children }: { titulo?: string; detalle?: string; activa?: Vista; pendientes?: number; acciones?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="t-cab en-cab"><div><h1>{titulo}</h1><p>{detalle}</p></div>{acciones ? <div className="en-acciones">{acciones}</div> : null}</div>
      {activa ? <Pestanas nombre="Pestañas de las entrevistas" lista={([["jornadas", "Jornadas"], ["sin", "Sin turno"], ["jurados", "Jurados"], ["config", "Configuración"]] as const).map(([v, texto]) => ({ href: v === "jornadas" ? RUTA : `${RUTA}?vista=${v}`, texto, activa: activa === v, n: v === "sin" ? pendientes : 0 }))} /> : null}
      <Listo />
      {children}
    </>
  );
}
