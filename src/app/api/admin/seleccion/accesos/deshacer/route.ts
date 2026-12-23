// POST /api/admin/seleccion/accesos/deshacer { id }: retira la última importación de accesos (solo administración).
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { puede } from "@/modules/auth/permisos";
import { registrarCambio } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { deshacerUltima } from "@/modules/seleccion/accesos/service";
import { IMPEDIMENTO } from "@/modules/seleccion/fase2/config";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  if (!puede(usuario.rol, "gestionar_accesos")) {
    await registrarCambio(usuario, "accesos_denegado", "deshacer", ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  const cuerpo = await leerCuerpo(req, z.object({ id: z.string().regex(/^[0-9a-f]{24}$/) }));
  if ("error" in cuerpo) return cuerpo.error;
  const r = await deshacerUltima(usuario, cuerpo.datos.id);
  if (!r.ok) return errorJson(409, "conflicto", r.error === "confirmada" ? { mensaje: IMPEDIMENTO.confirmada } : undefined);
  await registrarCambio(usuario, "accesos_deshechos", `importación ${r.importacion.numero}; personas=${r.importacion.personas}`, ipCliente(req)).catch((e: unknown) =>
    console.error("[accesos] Se deshizo, pero no quedó el registro de auditoría:", e instanceof Error ? e.name : "error"));
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
