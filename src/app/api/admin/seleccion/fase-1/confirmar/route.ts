// POST /api/admin/seleccion/fase-1/confirmar { revision }: bloquea la fase 1 y pasa a la fase 2 a quienes quedaron en
// «Pasa». No envía correos.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia, falloFase1, fuentesFase1, gestorFase1 } from "@/app/_datos/fase1";
import { alcanceDe } from "@/modules/auth/permisos";
import { confirmar } from "@/modules/seleccion/fase1/service";

export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFase1(req, "confirmar");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ revision: z.number().int().min(0) }));
  if ("error" in cuerpo) return cuerpo.error;
  const r = await confirmar(fuentesFase1, alcanceDe(g.usuario), g.usuario, cuerpo.datos.revision);
  if (!r.ok) return falloFase1(r);
  await constancia(req, g.usuario, "fase1_confirmada", `versión ${r.version}; evaluadas=${r.total}; pasan=${r.pasan}`);
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
