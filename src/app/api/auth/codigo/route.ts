// POST /api/auth/codigo: segundo paso del ingreso. Con el pase que dejó la contraseña correcta y un código de la app (o
// de recuperación) abre la sesión. Si el pase venció, responde 410 y hay que volver a escribir la contraseña.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { RUTA_CAMBIO, RUTA_CUENTA, RUTA_INICIO } from "@/modules/auth/config/acceso";
import { ingresarConCodigo } from "@/modules/auth/segundo/service";
import { leerCookie, nombreCookie, nombreCookiePase, opcionesCookie } from "@/modules/auth/sesion";

const Cuerpo = z.object({ codigo: z.string().min(1).max(30) }).strict();

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const r = await ingresarConCodigo(leerCookie(req, nombreCookiePase()), cuerpo.datos.codigo, { ip: ipCliente(req) });
    if (!r.ok) {
      if (r.error === "limite") return errorJson(429, "limite", { reintentarEnSeg: r.reintentarEnSeg });
      return r.error === "pase" ? errorJson(410, "enlace") : errorJson(401, "codigo");
    }
    // Con un código de recuperación se llega a «Mi cuenta», que dice cuántos quedan.
    const destino = r.debeCambiarClave ? RUTA_CAMBIO : r.quedan === undefined ? RUTA_INICIO : RUTA_CUENTA;
    const res = NextResponse.json({ ok: true, destino }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(nombreCookie(), r.token, opcionesCookie());
    res.cookies.set(nombreCookiePase(), "", opcionesCookie(0));
    return res;
  } catch (e) {
    console.error("[auth] Error al revisar el código:", e instanceof Error ? e.message : e);
    return errorJson(500, "interno");
  }
}
