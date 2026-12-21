// GET /api/salud: 200 si la app puede guardar inscripciones, 503 si no. Pública y sin detalles: la consulta un
// monitor externo, que es quien avisa cuando la app completa está caída (docs/operacion/alertas.md).
import { NextResponse } from "next/server";
import { appSana } from "@/shared/http/salud";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const ok = await appSana();
  return NextResponse.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
