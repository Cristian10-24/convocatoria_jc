// POST /api/admin/seleccion/fase-1/simular { revision }: evalúa a todas las personas inscritas. No cambia a nadie de fase.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia, falloFase1, fuentesFase1, gestorFase1 } from "@/app/_datos/fase1";
import { simular } from "@/modules/seleccion/fase1/service";

export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFase1(req, "simular");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ revision: z.number().int().min(0) }));
  if ("error" in cuerpo) return cuerpo.error;
  const r = await simular(fuentesFase1, g.usuario, cuerpo.datos.revision);
  if (!r.ok) return falloFase1(r);
  await constancia(req, g.usuario, "fase1_simulada", `versión ${r.version}; evaluadas=${r.total}; pasarían=${r.pasan}`);
  // Los totales son de todos los países: la pantalla los pide aparte, según los de cada quien.
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
