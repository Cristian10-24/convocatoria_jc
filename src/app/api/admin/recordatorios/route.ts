// POST /api/admin/recordatorios: envía el correo de recordatorio a los borradores elegidos. Exige el permiso
// "enviar_recordatorios"; el alcance por país se aplica en el servidor. Máximo 2 por persona, nunca a quien completó
// o pidió no recibirlos (lo controla el servicio). Queda en la auditoría.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { enviarRecordatorios } from "@/modules/inscripcion/borradores/service";

export const maxDuration = 60;
const Cuerpo = z.object({ ids: z.array(z.string().regex(/^[0-9a-f]{24}$/)).min(1).max(200) });

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req, "enviar_recordatorios");
  if ("error" in sesion) return sesion.error;
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const r = await enviarRecordatorios(cuerpo.datos.ids, alcanceDe(sesion.usuario), sesion.usuario.usuario);
    await registrarExportacion(sesion.usuario, `recordatorios: pedidos=${cuerpo.datos.ids.length}; enviados=${r.enviados}; omitidos=${r.omitidos}; fallidos=${r.fallidos}`, ipCliente(req));
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[recordatorios] Error:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
