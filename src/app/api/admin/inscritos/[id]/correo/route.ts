// POST /api/admin/inscritos/<id>/correo: reenvía la confirmación (solo Administración). Fuera del alcance responde
// 404, igual que si la inscripción no existiera. El envío se hace aquí mismo: quien lo pide ve el resultado.
import { NextResponse } from "next/server";
import { errorJson, mismoOrigen } from "@/shared/http/peticion";
import { notificador } from "@/shared/notificaciones/notificador";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirApi } from "@/modules/auth/servidor";
import { reenviarConfirmacion } from "@/modules/inscripcion/correo/service";
import { buscarInscripcion } from "@/modules/inscripcion/panel/consultas";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req, "reenviar_correos");
  if ("error" in sesion) return sesion.error;
  try {
    const doc = await buscarInscripcion(alcanceDe(sesion.usuario), (await params).id);
    if (!doc) return errorJson(404, "no_encontrado");
    const registros = await reenviarConfirmacion(doc._id);
    return NextResponse.json(
      { total: registros.length, enviados: registros.filter((r) => r.estado === "enviado").length, desactivado: !notificador().activo },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[correo] Error al reenviar:", e instanceof Error ? e.message : "error");
    return errorJson(500, "interno");
  }
}
