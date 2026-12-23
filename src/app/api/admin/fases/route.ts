// POST /api/admin/fases: agrega, edita, mueve, activa o amplía una fase (solo administración). Un intento sin permiso se
// rechaza y queda en la auditoría.
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { puede } from "@/modules/auth/permisos";
import { registrarCambio } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { cambiarFases, CuerpoFases } from "@/modules/fases/service";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  if (!puede(usuario.rol, "configurar_convocatoria")) {
    await registrarCambio(usuario, "fases_denegado", "", ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  const cuerpo = await leerCuerpo(req, CuerpoFases);
  if ("error" in cuerpo) return cuerpo.error;

  const r = await cambiarFases(cuerpo.datos, usuario);
  if (!r.ok) {
    return r.error === "conflicto"
      ? errorJson(409, "conflicto", { mensaje: "Otra persona cambió las fases mientras tanto y no guardamos lo tuyo. Ya ves lo último: revisa y vuelve a intentarlo." })
      : errorJson(400, "datos_invalidos", { mensaje: r.mensaje, errores: r.errores });
  }
  // El cambio ya quedó guardado con su historial: si falla esta segunda constancia, no se le dice que falló.
  if (r.cambio) {
    await registrarCambio(usuario, "fases_cambiadas", r.cambio, ipCliente(req)).catch((e: unknown) =>
      console.error("[fases] El cambio se guardó, pero no su registro de auditoría:", e instanceof Error ? e.name : "error"));
  }
  return NextResponse.json({ ok: true, aviso: r.aviso }, { headers: { "Cache-Control": "no-store" } });
}
