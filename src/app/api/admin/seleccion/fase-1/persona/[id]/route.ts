// GET /api/admin/seleccion/fase-1/persona/<id>: detalle del resultado de una persona. Género y poblaciones solo se envían a
// quien puede verlos.
import { NextResponse } from "next/server";
import { errorJson } from "@/shared/http/peticion";
import { fuentesFase1 } from "@/app/_datos/fase1";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirApi } from "@/modules/auth/servidor";
import { verPersona } from "@/modules/seleccion/fase1/service";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const sesion = await exigirApi(req, "ver_inscritos");
  if ("error" in sesion) return sesion.error;
  const { id } = await params;
  const d = /^[0-9a-f]{24}$/.test(id) ? await verPersona(fuentesFase1, alcanceDe(sesion.usuario), id) : null;
  return d ? NextResponse.json(d, { headers: { "Cache-Control": "no-store" } }) : errorJson(404, "no_encontrado");
}
