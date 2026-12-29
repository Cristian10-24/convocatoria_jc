// GET /api/jurado/:n: la tabla del jurado que tiene la sesión, o sus cambios (?que=cambios). POST: lo que envía desde ella.
import { NextResponse } from "next/server";
import { constanciaEntrevistas, falloEntrevistas, fuenteJurado, gestorEntrevistas, numero } from "@/app/_datos/entrevistas";
import { exigirApi } from "@/modules/auth/servidor";
import { AccionJurado, hacerJurado, misCambios, verTabla } from "@/modules/entrevistas/jurado";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";

const NO_GUARDAR = { headers: { "Cache-Control": "no-store" } };
type Ctx = { params: Promise<{ n: string }> };

export async function GET(req: Request, ctx: Ctx): Promise<NextResponse> {
  const s = await exigirApi(req, "calificar_entrevistas");
  if ("error" in s) return s.error;
  const n = numero((await ctx.params).n), no = () => errorJson(404, "no_encontrado", { mensaje: "Ya no estás en el equipo de esta jornada." });
  if (new URL(req.url).searchParams.get("que") === "cambios") { const cambios = await misCambios(fuenteJurado, s.usuario.id, n); return cambios ? NextResponse.json({ cambios }, NO_GUARDAR) : no(); }
  const t = await verTabla(fuenteJurado, s.usuario.id, n);
  return t ? NextResponse.json(t, NO_GUARDAR) : no();
}

export async function POST(req: Request, ctx: Ctx): Promise<NextResponse> {
  const g = await gestorEntrevistas(req, "calificación", "calificar_entrevistas");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, AccionJurado);
  if ("error" in cuerpo) return cuerpo.error;
  const r = await hacerJurado(fuenteJurado, g.usuario, numero((await ctx.params).n), cuerpo.datos);
  if (!r.ok) return falloEntrevistas(r);
  if (r.cambio) await constanciaEntrevistas(req, g.usuario, "entrevistas_nota", r.cambio);
  return NextResponse.json({ ok: true, ...(r.ops ? { ops: r.ops } : {}) }, NO_GUARDAR);
}
