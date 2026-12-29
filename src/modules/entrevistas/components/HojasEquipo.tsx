"use client";
import type { Hoja, QueImprimir } from "../hoja";
import Hojas from "./Hojas";
import { cambiar } from "./peticiones";
import { RUTA } from "./ruta";

export default function HojasEquipo({ n, paneles, total, q, hojas, aviso }: { n: number; paneles: number; total: number; q: QueImprimir; hojas: Hoja[]; aviso: { vieja: number; textos: string[] } | null }) {
  const pdf = `/api/admin/seleccion/entrevistas/pdf?${new URLSearchParams({ n: String(n), que: q.que, panel: String(q.panel), puesto: q.puesto })}`;
  return <Hojas hojas={hojas} volver={`${RUTA}/${n}`} pdf={pdf} aviso={aviso} elegir={{ ruta: `${RUTA}/${n}/hojas`, q, paneles, total }}
    anotar={async () => { const r = await cambiar({ accion: "imprimi", n, hojas: hojas.map((h) => ({ p: h.panel, puesto: h.puesto, v: h.v })) }); if (!r.ok) throw new Error(r.mensaje); }} />;
}
