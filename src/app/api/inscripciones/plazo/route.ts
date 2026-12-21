// POST /api/inscripciones/plazo: el formulario pregunta, al abrirse, si todavía se puede inscribir. Con la convocatoria
// abierta recibe un pase firmado con la hora de inicio; en la prórroga del cierre solo sigue quien ya había empezado.
// Hace falta porque las páginas son estáticas: una página vieja puede decir «Abiertas» después del cierre.
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { CuerpoPlazo } from "@/modules/inscripcion/api";
import { consultarPlazo } from "@/modules/inscripcion/plazo";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, CuerpoPlazo);
  if ("error" in cuerpo) return cuerpo.error;
  const { pais, pase, sesion } = cuerpo.datos;
  try {
    // Alto a propósito: los colegios comparten IP y se consulta una vez por visita.
    const limite = await consumir("plazo", ipCliente(req), 1500);
    if (!limite.permitido) return errorJson(429, "limite");
    return NextResponse.json(await consultarPlazo(pais, { pase, sesion }), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[inscripcion] No se pudo consultar el plazo:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
