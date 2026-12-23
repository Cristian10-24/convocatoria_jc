// POST /api/admin/seleccion/accesos/<id de la inscripción>/correo { correo? }: envía los accesos a una persona (solo
// administración). Con `correo` distinto, primero corrige la dirección de su inscripción. La auditoría no guarda direcciones.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { correoValido, normalizarCorreo } from "@/shared/validation/correo";
import { corregirCorreo, personas } from "@/app/_datos/personas";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { registrarCambio } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { IMPEDIMENTO } from "@/modules/seleccion/fase2/config";
import { enviarAUna } from "@/modules/seleccion/fase2/envio";

export const maxDuration = 30;

const Cuerpo = z.object({ correo: z.string().max(200).transform(normalizarCorreo).refine(correoValido, "Escribe un correo válido.").optional() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  if (!puede(usuario.rol, "gestionar_accesos")) {
    await registrarCambio(usuario, "accesos_denegado", "enviar correo", ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return errorJson(400, "datos_invalidos", { mensaje: "Escribe un correo válido." });
  const { correo } = cuerpo.datos;
  const r = await enviarAUna(personas, alcanceDe(usuario), usuario, (await params).id,
    correo ? { correo, guardar: corregirCorreo, registrar: (radicado) => registrarCambio(usuario, "correo_corregido", radicado, ipCliente(req)) } : null);
  if (r.radicado) await registrarCambio(usuario, "acceso_enviado", `${r.radicado}; ${r.ok ? "enviado" : "no salió"}`, ipCliente(req)).catch(() => {});
  if (r.ok) return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  if (r.error === "no_encontrado") return errorJson(404, "no_encontrado", { mensaje: "Esta persona ya no tiene acceso. Recarga la página." });
  if (r.error === "fallo") return errorJson(503, "correo", { mensaje: "El correo no salió. Revisa la dirección e inténtalo otra vez en unos minutos." });
  if (r.error === "ocupado") return errorJson(409, "conflicto", { mensaje: "Este correo se está enviando o alguien cambió la dirección. Recarga la página en un minuto." });
  return errorJson(409, "conflicto", { mensaje: IMPEDIMENTO[r.error] });
}
