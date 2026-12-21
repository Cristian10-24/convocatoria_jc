// GET /api/cron/respaldo: copia de seguridad. La llama la tarea programada de Vercel con CRON_SECRET.
import { NextResponse } from "next/server";
import { errorJson } from "@/shared/http/peticion";
import { esTareaProgramada } from "@/shared/security/cron";
import { ejecutarRespaldo } from "@/modules/respaldo/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  if (!esTareaProgramada(req)) return errorJson(401, "sesion");
  const r = await ejecutarRespaldo();
  return NextResponse.json(r, { status: r.ok || r.motivo === "en_curso" ? 200 : r.motivo === "desactivado" ? 503 : 500, headers: { "Cache-Control": "no-store" } });
}
