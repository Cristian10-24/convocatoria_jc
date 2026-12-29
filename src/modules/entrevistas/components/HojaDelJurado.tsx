"use client";
import { RUTA_JURADO } from "../config";
import type { Hoja } from "../hoja";
import Hojas from "./Hojas";
import { enviarJurado } from "./useMesa";

export default function HojaDelJurado({ n, hoja, aviso }: { n: number; hoja: Hoja; aviso: { vieja: number; textos: string[] } | null }) {
  return <main className="en-jcont"><Hojas hojas={[hoja]} volver={`${RUTA_JURADO}/${n}`} pdf={`/api/jurado/${n}/pdf`} aviso={aviso} anotar={async () => { const r = await enviarJurado(n, { accion: "imprimi", v: hoja.v }); if (!r.ok) throw new Error(r.mensaje); }} /></main>;
}
