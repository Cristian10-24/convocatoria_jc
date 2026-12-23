// POST /api/admin/seleccion/fase-2/simular { revision }: calcula quién pasaría a entrevista. No cambia a nadie de fase.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia2, falloFase2, fuentesFase2, gestorFase2 } from "@/app/_datos/fase2panel";
import { simularFase2 } from "@/modules/seleccion/fase2/service";

export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFase2(req, "simular");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ revision: z.number().int().min(0) }));
  if ("error" in cuerpo) return cuerpo.error;
  const r = await simularFase2(fuentesFase2, g.usuario, cuerpo.datos.revision);
  if (!r.ok) return falloFase2(r);
  await constancia2(req, g.usuario, "fase2_simulada", `versión ${r.version}; evaluadas=${r.total}; pasarían=${r.pasan}`);
  // Los totales son de todos los países: la pantalla los pide aparte, según los de cada quien.
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
