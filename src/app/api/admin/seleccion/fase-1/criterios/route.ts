// PUT /api/admin/seleccion/fase-1/criterios: guarda los criterios, el puntaje mínimo y el estimado por ciudad.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia, falloFase1, fuentesFase1, gestorFase1 } from "@/app/_datos/fase1";
import { alcanceDe } from "@/modules/auth/permisos";
import { AjustesZ } from "@/modules/seleccion/fase1/criterios";
import { guardarAjustes } from "@/modules/seleccion/fase1/service";

export async function PUT(req: Request): Promise<NextResponse> {
  const g = await gestorFase1(req, "criterios");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ revision: z.number().int().min(0), ajustes: AjustesZ }));
  if ("error" in cuerpo) return cuerpo.error;
  const { revision, ajustes } = cuerpo.datos;
  const r = await guardarAjustes(fuentesFase1, alcanceDe(g.usuario), g.usuario, revision, ajustes);
  if (!r.ok) return falloFase1(r);
  await constancia(req, g.usuario, "fase1_criterios", `versión ${r.version}; criterios=${ajustes.criterios.length}; mínimo=${ajustes.minimo}`);
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
