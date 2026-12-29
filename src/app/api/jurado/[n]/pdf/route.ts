// GET /api/jurado/:n/pdf: la hoja de papel del jurado que tiene la sesión.
import type { NextResponse } from "next/server";
import { archivo, fuenteJurado, numero } from "@/app/_datos/entrevistas";
import { exigirApi } from "@/modules/auth/servidor";
import { NOMBRE_PUESTO } from "@/modules/entrevistas/config";
import { hojaJurado } from "@/modules/entrevistas/imprimir";
import { pdfDeHojas } from "@/modules/entrevistas/pdf";
import { errorJson } from "@/shared/http/peticion";

export async function GET(req: Request, ctx: { params: Promise<{ n: string }> }): Promise<NextResponse> {
  const s = await exigirApi(req, "calificar_entrevistas");
  if ("error" in s) return s.error;
  const r = await hojaJurado(fuenteJurado, s.usuario.id, numero((await ctx.params).n));
  if (!r) return errorJson(404, "no_encontrado");
  const nombre = `Mi hoja ${r.j.codigo} ${NOMBRE_PUESTO[r.puesto]}`;
  return archivo(pdfDeHojas(r.hojas, nombre), "application/pdf", `${nombre}.pdf`);
}
