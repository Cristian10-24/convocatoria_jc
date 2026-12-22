// PATCH /api/admin/paises/<col|ecu|pan|uy>: cambia el estado y las fechas de un país (solo administración). Un intento sin
// permiso se rechaza y queda en la auditoría. Las páginas públicas toman el cambio solas en menos de un minuto.
import { NextResponse } from "next/server";
import { esPais } from "@/shared/config/paises";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { puede } from "@/modules/auth/permisos";
import { registrarCambioPais } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { cambiarPais, CuerpoCambio } from "@/modules/paises/service";

export async function PATCH(req: Request, { params }: { params: Promise<{ pais: string }> }): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  const { pais } = await params;
  if (!puede(usuario.rol, "configurar_convocatoria")) {
    await registrarCambioPais(usuario, "pais_denegado", `pais=${pais.slice(0, 20)}`, ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  if (!esPais(pais)) return errorJson(404, "no_encontrado");
  const cuerpo = await leerCuerpo(req, CuerpoCambio);
  if ("error" in cuerpo) return cuerpo.error;

  const r = await cambiarPais(pais, cuerpo.datos, usuario);
  if (!r.ok) return r.error === "conflicto" ? errorJson(409, "conflicto", { actual: r.actual }) : errorJson(400, "datos_invalidos", { errores: r.errores });
  // El cambio ya quedó guardado con su historial: si falla esta segunda constancia, no se le dice que falló.
  if (r.cambio) {
    await registrarCambioPais(usuario, "pais_cambiado", `pais=${pais}; ${r.cambio}`, ipCliente(req)).catch((e: unknown) =>
      console.error("[paises] El cambio se guardó, pero no su registro de auditoría:", e instanceof Error ? e.name : "error"));
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
