// POST /api/admin/correos/prueba: envía el correo, con datos inventados, a quien lo pide (solo administración).
import { NextResponse } from "next/server";
import { leerCuerpo } from "@/shared/http/peticion";
import { CuerpoPrueba, enviarPrueba } from "@/modules/correos/service";
import { constanciaCorreos, falloCorreos, gestorCorreos } from "@/app/_datos/correos";

export const maxDuration = 60;
export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorCorreos(req, "prueba");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, CuerpoPrueba);
  if ("error" in cuerpo) return cuerpo.error;
  const r = await enviarPrueba(cuerpo.datos, g.usuario);
  if (!r.ok) return falloCorreos(r);
  await constanciaCorreos(req, g.usuario, "correos_prueba", r.nombre);
  return NextResponse.json({ ok: true, en: r.en }, { headers: { "Cache-Control": "no-store" } });
}
