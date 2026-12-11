// POST /api/seguimiento: un evento del recorrido por el formulario (seguimiento propio, anónimo, sin cookies).
// Llega con navigator.sendBeacon (text/plain con JSON). Mismo origen → tamaño y forma (zod) → límite por IP →
// registro. Responde 204 sin cuerpo; los errores nunca llegan al formulario (sendBeacon no espera respuesta).
import { NextResponse } from "next/server";
import { entorno } from "@/shared/config/env";
import { errorJson, ipCliente, leerCuerpo } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { CuerpoSeguimiento, LIMITE_SEGUIMIENTO } from "@/modules/inscripcion/seguimiento/contrato";
import { dispositivoDe, registrarEvento } from "@/modules/inscripcion/seguimiento/repository";

/** Mismo origen: Origin igual al host, o sin Origin pero con Sec-Fetch-Site same-origin (algunos sendBeacon). */
function mismoSitio(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return req.headers.get("sec-fetch-site") === "same-origin";
  try {
    return new URL(origen).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoSitio(req)) return errorJson(403, "origen");
  if (Number(req.headers.get("content-length") ?? "0") > 4096) return errorJson(413, "muy_grande");
  const cuerpo = await leerCuerpo(req, CuerpoSeguimiento);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const limite = await consumir("seguimiento", ipCliente(req), LIMITE_SEGUIMIENTO);
    if (!limite.permitido) return errorJson(429, "limite");
    await registrarEvento(cuerpo.datos, { convocatoria: entorno().CONVOCATORIA_ID, dispositivo: dispositivoDe(req.headers.get("user-agent") ?? ""), ahora: new Date() });
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[seguimiento] No se pudo registrar:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
