// POST /api/admin/seleccion/fase-2/confirmar { revision }: bloquea la fase 2 y pasa a entrevista a quienes quedaron en
// «Pasa». No envía correos.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia2, falloFase2, fuentesFase2, gestorFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe } from "@/modules/auth/permisos";
import { confirmarFase2 } from "@/modules/seleccion/fase2/service";

export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFase2(req, "confirmar");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ revision: z.number().int().min(0) }));
  if ("error" in cuerpo) return cuerpo.error;
  const r = await confirmarFase2(fuentesFase2, alcanceDe(g.usuario), g.usuario, cuerpo.datos.revision);
  if (!r.ok) return falloFase2(r);
  await constancia2(req, g.usuario, "fase2_confirmada", `versión ${r.version}; evaluadas=${r.total}; pasan=${r.pasan}`);
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
