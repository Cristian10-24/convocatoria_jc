// GET /api/salud/respaldo: 200 si hay una copia de seguridad reciente, 503 si no. Sin detalles, para el monitor externo.
import { NextResponse } from "next/server";
import { errorJson, ipCliente } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { respaldoAlDia } from "@/modules/respaldo/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<NextResponse> {
  try {
    if (!(await consumir("salud", ipCliente(req), 120)).permitido) return errorJson(429, "limite");
    const ok = await respaldoAlDia();
    return NextResponse.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
