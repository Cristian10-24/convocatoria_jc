// GET /api/admin/seleccion/fase-2/persona/<id>: tareas, respuestas y decisión de una persona de un país asignado. Nunca trae
// el usuario ni la contraseña de la prueba.
import { NextResponse } from "next/server";
import { errorJson } from "@/shared/http/peticion";
import { fuentesFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirApi } from "@/modules/auth/servidor";
import { verPersonaFase2 } from "@/modules/seleccion/fase2/service";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const sesion = await exigirApi(req, "ver_inscritos");
  if ("error" in sesion) return sesion.error;
  const d = await verPersonaFase2(fuentesFase2, alcanceDe(sesion.usuario), (await params).id);
  return d ? NextResponse.json(d, { headers: { "Cache-Control": "no-store" } }) : errorJson(404, "no_encontrado");
}
