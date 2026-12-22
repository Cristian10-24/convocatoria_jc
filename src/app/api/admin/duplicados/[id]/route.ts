// POST /api/admin/duplicados/<id de una inscripción>: decide sobre su grupo de posibles duplicados (solo administración).
// No borra ni modifica inscripciones, y no envía correos. Un intento sin permiso se rechaza y queda en la auditoría.
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { registrarCambio } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { CuerpoDecision, decidirGrupo } from "@/modules/inscripcion/panel/revision";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  const { id } = await params;
  if (!puede(usuario.rol, "decidir_duplicados")) {
    await registrarCambio(usuario, "duplicado_denegado", `id=${id.slice(0, 24)}`, ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  const cuerpo = await leerCuerpo(req, CuerpoDecision);
  if ("error" in cuerpo) return cuerpo.error;

  const r = await decidirGrupo(alcanceDe(usuario), id, cuerpo.datos, usuario);
  if (!r.ok) return errorJson(r.error === "conflicto" ? 409 : r.error === "no_encontrado" ? 404 : 400, r.error);
  // La decisión ya quedó guardada con su autor: si falla esta segunda constancia, no se le dice que falló.
  await registrarCambio(usuario, "duplicado_decidido", r.detalle, ipCliente(req)).catch((e: unknown) =>
    console.error("[duplicados] La decisión se guardó, pero no su registro de auditoría:", e instanceof Error ? e.name : "error"));
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
