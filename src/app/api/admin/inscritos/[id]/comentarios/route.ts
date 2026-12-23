// POST /api/admin/inscritos/<id>/comentarios { texto }: agrega un comentario del equipo a la ficha. No se editan ni se borran.
import { NextResponse } from "next/server";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";
import { constanciaFicha, gestorFicha } from "@/app/_datos/inscrito";
import { agregarComentario, CuerpoComentario } from "@/modules/ficha/comentarios";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params, g = await gestorFicha(req, id, "comentar");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, CuerpoComentario);
  if ("error" in cuerpo) return errorJson(400, "datos_invalidos", { mensaje: "Escribe un comentario de máximo 1.000 letras." });
  await agregarComentario(id, cuerpo.datos.texto, g.usuario);
  await constanciaFicha(req, g.usuario, "inscrito_comentado", g.doc.radicado);
  return NextResponse.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
