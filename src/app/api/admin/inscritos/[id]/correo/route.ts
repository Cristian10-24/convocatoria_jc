// POST /api/admin/inscritos/<id>/correo { tipo }: envía otra vez una confirmación, a la dirección que hoy tiene la ficha
// (solo administración). El envío se hace aquí mismo: quien lo pide ve el resultado.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";
import { notificador } from "@/shared/notificaciones/notificador";
import { constanciaFicha, gestorFicha } from "@/app/_datos/inscrito";
import { TIPOS_CORREO } from "@/modules/inscripcion/correo/repository";
import { reenviarConfirmacion } from "@/modules/inscripcion/correo/service";

export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const g = await gestorFicha(req, (await params).id, "reenviar_correos");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, z.object({ tipo: z.enum(TIPOS_CORREO) }));
  if ("error" in cuerpo) return cuerpo.error;
  if (!notificador().activo) return errorJson(503, "correo", { mensaje: "El envío de correos no está configurado en el servidor." });
  try {
    const r = await reenviarConfirmacion(g.doc._id, cuerpo.datos.tipo);
    if (!r) return errorJson(409, "conflicto", { mensaje: "Este correo ya no aplica: recarga la página." });
    const ok = r.estado === "enviado";
    await constanciaFicha(req, g.usuario, "inscrito_correo", `${g.doc.radicado}; ${cuerpo.datos.tipo}; ${ok ? "enviado" : "no salió"}`);
    return ok ? NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } })
      : errorJson(503, "correo", { mensaje: "El correo no salió. Revisa la dirección e inténtalo otra vez en unos minutos." });
  } catch (e) {
    console.error("[correo] Error al reenviar:", e instanceof Error ? e.message : "error");
    return errorJson(500, "interno");
  }
}
