// POST /api/borradores/baja: «No quiero recibir más recordatorios» (enlace firmado del correo). Se respeta siempre.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { darDeBaja } from "@/modules/inscripcion/borradores/service";

const Cuerpo = z.object({ token: z.string().max(400) });

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const limite = await consumir("baja", ipCliente(req), 30);
    if (!limite.permitido) return errorJson(429, "limite");
    if (!(await darDeBaja(cuerpo.datos.token))) return errorJson(410, "enlace");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[borradores] No se pudo dar de baja:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
