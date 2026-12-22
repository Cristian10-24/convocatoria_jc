// GET /api/convocatoria/estado: qué ve el público de cada país ahora mismo. Lo consultan las páginas públicas, que son
// estáticas, para saber si quedaron viejas (shared/ui/EstadoAlDia.tsx). Pública y sin datos de nadie; la red de Vercel
// la guarda 10 segundos, así que miles de visitas llegan a la base como una consulta cada tanto.
import { NextResponse } from "next/server";
import { huellaDe } from "@/shared/config/convocatoria";
import { PAISES } from "@/shared/config/paises";
import { configVigente } from "@/shared/convocatoria/almacen";
import { errorJson } from "@/shared/http/peticion";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    const config = await configVigente();
    const estado = Object.fromEntries(PAISES.map((p) => [p, huellaDe(p, config)]));
    return NextResponse.json(estado, { headers: { "Cache-Control": "public, max-age=0, s-maxage=10" } });
  } catch (e) {
    console.error("[convocatoria] No se pudo leer el estado de los países:", e instanceof Error ? e.name : "error");
    return errorJson(503, "no_disponible");
  }
}
