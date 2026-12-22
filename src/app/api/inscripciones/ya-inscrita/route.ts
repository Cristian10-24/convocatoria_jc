// POST /api/inscripciones/ya-inscrita: ¿esa persona ya se inscribió? Solo dice que sí a quien conoce el documento y la fecha de
// nacimiento. Dos límites: por IP (alto: un colegio entero comparte conexión) y por documento, que impide adivinar la fecha.
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { hashIp } from "@/shared/security/hash";
import { consumir } from "@/shared/security/rateLimit";
import { CuerpoYaInscrita, type RespuestaYaInscrita } from "@/modules/inscripcion/api";
import { permisoSiInscrita } from "@/modules/inscripcion/consulta";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, CuerpoYaInscrita);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const { pais, documento } = cuerpo.datos;
    const porIp = await consumir("ya-inscrita", ipCliente(req), 600);
    const porDocumento = await consumir("ya-inscrita-doc", hashIp(`${pais}:${documento.replace(/[^0-9A-Za-z]/g, "").toUpperCase()}`), 10);
    if (!porIp.permitido || !porDocumento.permitido) return errorJson(429, "limite");
    const respuesta: RespuestaYaInscrita = { permiso: await permisoSiInscrita(cuerpo.datos) };
    return NextResponse.json(respuesta, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[ya-inscrita] Falló la consulta:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
