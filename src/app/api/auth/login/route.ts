// POST /api/auth/login: inicia sesión en el panel con el correo institucional (o el usuario anterior).
// Orden: mismo origen → tamaño y forma → bloqueo por intentos (por correo y por conexión) → bcrypt → cookie firmada.
// Clave incorrecta, usuario inexistente y usuario inactivo responden exactamente lo mismo.
import { NextResponse } from "next/server";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { MINUTOS_PASE, RUTA_CAMBIO, RUTA_CODIGO, RUTA_INICIO } from "@/modules/auth/config/acceso";
import { Credenciales } from "@/modules/auth/schema";
import { iniciarSesion } from "@/modules/auth/service";
import { nombreCookie, nombreCookiePase, opcionesCookie } from "@/modules/auth/sesion";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");

  const cuerpo = await leerCuerpo(req, Credenciales);
  if ("error" in cuerpo) return cuerpo.error;

  try {
    const r = await iniciarSesion(cuerpo.datos, { ip: ipCliente(req) });
    if (!r.ok) {
      if (r.error === "bloqueado") {
        const res = errorJson(429, "bloqueado", { reintentarEnSeg: r.reintentarEnSeg });
        res.headers.set("Retry-After", String(r.reintentarEnSeg));
        return res;
      }
      return errorJson(401, "credenciales", { quedan: r.quedan });
    }
    if ("pase" in r) {
      // Falta el segundo paso: todavía no hay sesión.
      const res = NextResponse.json({ ok: true, destino: RUTA_CODIGO }, { headers: { "Cache-Control": "no-store" } });
      res.cookies.set(nombreCookiePase(), r.pase, opcionesCookie(MINUTOS_PASE * 60));
      return res;
    }
    const destino = r.usuario.debeCambiarClave ? RUTA_CAMBIO : RUTA_INICIO;
    const res = NextResponse.json({ ok: true, destino }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(nombreCookie(), r.token, opcionesCookie());
    return res;
  } catch (e) {
    console.error("[auth] Error al iniciar sesión:", e instanceof Error ? e.message : e);
    return errorJson(500, "interno");
  }
}
