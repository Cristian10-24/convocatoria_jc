// POST /api/admin/seleccion/fase-2/cargas/<resultados|valoraciones>/deshacer { id }: retira la última importación.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";
import { constancia2, falloFase2, gestorFase2 } from "@/app/_datos/fase2panel";
import { esTipoArchivo } from "@/modules/seleccion/fase2/archivos";
import { deshacerArchivo2 } from "@/modules/seleccion/fase2/subir";

export async function POST(req: Request, { params }: { params: Promise<{ tipo: string }> }): Promise<NextResponse> {
  const { tipo } = await params;
  if (!esTipoArchivo(tipo)) return errorJson(404, "no_encontrado");
  const g = await gestorFase2(req, `deshacer ${tipo}`, "gestionar_accesos");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ id: z.string().regex(/^[0-9a-f]{24}$/) }));
  if ("error" in cuerpo) return cuerpo.error;
  const r = await deshacerArchivo2(tipo, g.usuario, cuerpo.datos.id);
  if (!r.ok) return falloFase2(r);
  await constancia2(req, g.usuario, "fase2_deshecha", `${tipo}, importación ${r.importacion.numero}; personas=${r.importacion.personas}`);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
