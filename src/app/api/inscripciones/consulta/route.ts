// POST /api/inscripciones/consulta: con el enlace del correo, los datos de la inscripción (solo lectura).
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { CuerpoConsulta } from "@/modules/inscripcion/api";
import { verInscripcion } from "@/modules/inscripcion/consulta";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, CuerpoConsulta);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    if (!(await consumir("consulta", ipCliente(req), 60)).permitido) return errorJson(429, "limite");
    const inscripcion = await verInscripcion(cuerpo.datos.token);
    if (!inscripcion) return errorJson(410, "enlace");
    return NextResponse.json({ inscripcion }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[consulta] Falló la consulta:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
