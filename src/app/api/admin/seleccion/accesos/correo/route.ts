// POST /api/admin/seleccion/accesos/correo { quienes, lote }: envía una tanda de correos con los accesos (solo administración).
// El navegador repite la petición con el mismo `lote` hasta que no quede nadie; dentro de un lote nadie recibe dos correos.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { personas } from "@/app/_datos/personas";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { registrarCambio } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { IMPEDIMENTO } from "@/modules/seleccion/fase2/config";
import { enviarTanda } from "@/modules/seleccion/fase2/envio";

export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  if (!puede(usuario.rol, "gestionar_accesos")) {
    await registrarCambio(usuario, "accesos_denegado", "enviar correos", ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  const cuerpo = await leerCuerpo(req, z.object({ quienes: z.enum(["falta", "todas"]), lote: z.uuid() }));
  if ("error" in cuerpo) return cuerpo.error;
  const r = await enviarTanda(personas, alcanceDe(usuario), usuario, cuerpo.datos);
  if (!r.ok) return errorJson(409, "conflicto", { mensaje: IMPEDIMENTO[r.error] });
  // Los correos ya salieron: si falla esta constancia, no se dice que falló el envío (cada uno guarda quién lo hizo).
  await registrarCambio(usuario, "accesos_enviados", `lote ${cuerpo.datos.lote.slice(0, 8)}; quienes=${cuerpo.datos.quienes}; enviados=${r.enviados}; fallidos=${r.fallidos}; quedan=${r.quedan}`, ipCliente(req)).catch((e: unknown) =>
    console.error("[accesos] Se enviaron, pero no quedó el registro de auditoría:", e instanceof Error ? e.name : "error"));
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
