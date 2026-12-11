// POST /api/borradores: guarda o actualiza el borrador de inscripción (solo datos de contacto) desde el paso de Datos
// personales. Mismo sitio → tamaño y forma (zod) → límite por IP → reglas del servicio. Responde 204 sin cuerpo:
// nunca devuelve datos. Si falla, el formulario sigue igual (es un envío en segundo plano).
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoSitio } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { CuerpoBorrador } from "@/modules/inscripcion/borradores/contrato";
import { guardarBorrador } from "@/modules/inscripcion/borradores/service";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoSitio(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, CuerpoBorrador);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const limite = await consumir("borrador", ipCliente(req), 600);
    if (!limite.permitido) return errorJson(429, "limite");
    const r = await guardarBorrador(cuerpo.datos);
    if (!r.ok) return errorJson(400, "datos_invalidos");
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[borradores] No se pudo guardar:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
