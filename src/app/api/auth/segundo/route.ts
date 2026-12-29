// POST /api/auth/segundo: cada persona activa, renueva o quita su segundo paso. No pasa por exigirApi: quien debe
// activarlo todavía no puede usar el resto del panel.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { activarSegundo, desactivarSegundo, prepararSegundo, renovarCodigos } from "@/modules/auth/segundo/service";
import { verificarSesion } from "@/modules/auth/service";
import { leerCookie, nombreCookie, opcionesCookie } from "@/modules/auth/sesion";

const clave = z.string().min(1).max(200), codigo = z.string().min(1).max(30);
const Cuerpo = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("preparar"), clave }).strict(),
  z.object({ accion: z.literal("activar"), codigo }).strict(),
  z.object({ accion: z.literal("renovar"), clave }).strict(),
  z.object({ accion: z.literal("quitar"), clave, codigo }).strict(),
]);

const ESTADO = { clave: 400, codigo: 400, limite: 429, vencido: 410, activo: 409, inactivo: 409 } as const;

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const u = await verificarSesion(leerCookie(req, nombreCookie()));
    if (!u) return errorJson(401, "sesion");
    if (u.debeCambiarClave) return errorJson(403, "cambiar_clave");
    const d = cuerpo.datos, ctx = { ip: ipCliente(req) };
    const r = d.accion === "preparar" ? await prepararSegundo(u.id, d.clave, ctx)
      : d.accion === "activar" ? await activarSegundo(u.id, d.codigo, ctx)
      : d.accion === "renovar" ? await renovarCodigos(u.id, d.clave, ctx)
      : await desactivarSegundo(u.id, d.clave, d.codigo, ctx);
    if (!r.ok) {
      const error = r.error === "clave" || r.error === "codigo" || r.error === "limite" ? r.error : r.error === "vencido" ? "enlace" : "conflicto";
      return errorJson(ESTADO[r.error], error, r.error === "limite" ? { reintentarEnSeg: r.reintentarEnSeg } : {});
    }
    const { token, ...visible } = { token: undefined, ...r };
    const res = NextResponse.json(visible, { headers: { "Cache-Control": "no-store" } });
    // Activarlo o quitarlo cierra todas las sesiones: esta sigue con una cookie nueva.
    if (token) res.cookies.set(nombreCookie(), token, opcionesCookie());
    return res;
  } catch (e) {
    console.error("[auth] Error en el segundo paso:", e instanceof Error ? e.message : e);
    return errorJson(500, "interno");
  }
}
