// POST /api/admin/correos/envio: empieza, sigue, pausa o reanuda un envío (solo administración). La página abierta pide una
// tanda tras otra; si se cierra, el envío queda en pausa y nadie recibe el correo dos veces.
import { NextResponse } from "next/server";
import { leerCuerpo } from "@/shared/http/peticion";
import { personas } from "@/modules/correos/reglas";
import { CuerpoEnvio, iniciarEnvio, pausarOReanudar, siguienteTanda } from "@/modules/correos/service";
import { constanciaCorreos, falloCorreos, fuenteCorreos, gestorCorreos } from "@/app/_datos/correos";

export const maxDuration = 60;
const listo = (r: object) => NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorCorreos(req, "envio");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, CuerpoEnvio);
  if ("error" in cuerpo) return cuerpo.error;
  const d = cuerpo.datos;
  if (d.accion === "tanda") {
    const r = await siguienteTanda(fuenteCorreos(), d.clave, d.lote);
    return r.ok ? listo(r) : falloCorreos(r);
  }
  if (d.accion === "iniciar") {
    const r = await iniciarEnvio(fuenteCorreos(), d, g.usuario);
    if (!r.ok) return falloCorreos(r);
    await constanciaCorreos(req, g.usuario, "correos_envio", `Empezó: ${r.nombre}, ${personas(r.total)}${d.quienes === "fallidos" ? " a quienes no les salió" : ""}`);
    return listo({ ok: true, lote: r.lote });
  }
  const r = await pausarOReanudar(d.clave, d.lote, d.accion);
  if (!r.ok) return falloCorreos(r);
  await constanciaCorreos(req, g.usuario, "correos_envio", `${d.accion === "pausar" ? "Pausó" : "Reanudó"}: ${r.nombre}`);
  return listo({ ok: true });
}
