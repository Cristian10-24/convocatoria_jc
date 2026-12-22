// POST /api/inscripciones/enlace: envía al correo registrado un enlace para ver la inscripción. Exige el permiso firmado.
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { CuerpoEnlace } from "@/modules/inscripcion/api";
import { enviarEnlace } from "@/modules/inscripcion/consulta";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, CuerpoEnlace);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    if (!(await consumir("enlace", ipCliente(req), 60)).permitido) return errorJson(429, "limite");
    const r = await enviarEnlace(cuerpo.datos.permiso);
    if (!r.ok) return errorJson(r.error === "limite" ? 429 : r.error === "enlace" ? 410 : 503, r.error);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[enlace] Falló la consulta:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
