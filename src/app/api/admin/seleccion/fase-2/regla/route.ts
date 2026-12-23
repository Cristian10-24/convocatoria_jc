// PUT /api/admin/seleccion/fase-2/regla: guarda quiénes pasan a entrevista y el estimado por ciudad.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia2, falloFase2, fuentesFase2, gestorFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe } from "@/modules/auth/permisos";
import { Estimado, Regla } from "@/modules/seleccion/fase2/regla";
import { guardarRegla } from "@/modules/seleccion/fase2/service";

export async function PUT(req: Request): Promise<NextResponse> {
  const g = await gestorFase2(req, "regla");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ revision: z.number().int().min(0), regla: Regla, estimado: Estimado }));
  if ("error" in cuerpo) return cuerpo.error;
  const { revision, regla, estimado } = cuerpo.datos;
  const r = await guardarRegla(fuentesFase2, alcanceDe(g.usuario), g.usuario, revision, { regla, estimado });
  if (!r.ok) return falloFase2(r);
  await constancia2(req, g.usuario, "fase2_regla", r.cambio ? `versión ${r.version}; mínimo=${regla.minimo}; las respuestas deben cumplir=${regla.cumplir ? "sí" : "no"}; ciudades con otro mínimo=${Object.keys(regla.ciudades).length}` : "solo el estimado");
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
