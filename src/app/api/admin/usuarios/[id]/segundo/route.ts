// POST /api/admin/usuarios/<id>/segundo: quita el segundo paso a quien perdió su celular y sus códigos (solo admin).
// El propio se quita en «Mi cuenta», con contraseña y código.
import { NextResponse } from "next/server";
import { errorJson, mismoOrigen } from "@/shared/http/peticion";
import { MENSAJES_AUTH } from "@/modules/auth/config/textos";
import { quitarSegundoA } from "@/modules/auth/segundo/service";
import { exigirApi } from "@/modules/auth/servidor";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req, "gestionar_usuarios");
  if ("error" in sesion) return sesion.error;
  const { id } = await params;
  if (id === sesion.usuario.id) return errorJson(409, "sin_permiso", { mensaje: MENSAJES_AUTH.segundoPropio });
  if (!(await quitarSegundoA(id, sesion.usuario.usuario))) return errorJson(404, "no_encontrado", { mensaje: MENSAJES_AUTH.sinSegundo });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
