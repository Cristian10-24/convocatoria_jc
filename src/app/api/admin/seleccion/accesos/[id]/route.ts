// POST /api/admin/seleccion/accesos/<id de la inscripción>: usuario, contraseña y enlace de una persona (solo
// administración). Es POST porque cada consulta queda registrada, y se registra antes de mostrar.
import { NextResponse } from "next/server";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import { personas } from "@/app/_datos/personas";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { registrarCambio } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { verAcceso } from "@/modules/seleccion/accesos/service";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  if (!puede(usuario.rol, "gestionar_accesos")) {
    await registrarCambio(usuario, "accesos_denegado", "ver acceso", ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  const { id } = await params;
  try {
    const acceso = await verAcceso(personas, alcanceDe(usuario), id, (radicado) => registrarCambio(usuario, "acceso_visto", radicado, ipCliente(req)));
    return acceso ? NextResponse.json(acceso, { headers: { "Cache-Control": "no-store" } }) : errorJson(404, "no_encontrado");
  } catch (e) {
    // El mensaje no trae credenciales: solo dice si faltó la clave, si cambió o si el dato se alteró.
    console.error("[accesos] No se pudo abrir un acceso:", e instanceof Error ? e.message : "error");
    return errorJson(503, "no_disponible");
  }
}
