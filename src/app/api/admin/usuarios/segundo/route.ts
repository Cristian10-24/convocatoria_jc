// PUT /api/admin/usuarios/segundo: exigir (o dejar de exigir) el segundo paso a todo el equipo (solo admin).
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { MENSAJES_AUTH } from "@/modules/auth/config/textos";
import { exigirSegundo } from "@/modules/auth/segundo/service";
import { exigirApi } from "@/modules/auth/servidor";

export async function PUT(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req, "gestionar_usuarios");
  if ("error" in sesion) return sesion.error;
  const cuerpo = await leerCuerpo(req, z.object({ exigir: z.boolean() }).strict());
  if ("error" in cuerpo) return cuerpo.error;
  const r = await exigirSegundo(cuerpo.datos.exigir, sesion.usuario);
  if (!r.ok) return errorJson(409, "conflicto", { mensaje: MENSAJES_AUTH.exigirSinTenerlo });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
