// POST /api/admin/correos/plantilla: guarda el texto de un correo de fase (solo administración).
import { NextResponse } from "next/server";
import { leerCuerpo } from "@/shared/http/peticion";
import { CuerpoPlantilla, guardarPlantilla } from "@/modules/correos/service";
import { constanciaCorreos, falloCorreos, gestorCorreos } from "@/app/_datos/correos";

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorCorreos(req, "plantilla");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, CuerpoPlantilla);
  if ("error" in cuerpo) return cuerpo.error;
  const r = await guardarPlantilla(cuerpo.datos, g.usuario);
  if (!r.ok) return falloCorreos(r);
  if (r.cambio) await constanciaCorreos(req, g.usuario, "correos_plantilla", r.nombre);
  return NextResponse.json({ ok: true, version: r.version, aviso: r.cambio ? `Guardamos la plantilla de ${r.nombre}. Antes de enviarla hay que probarla.` : "La plantilla quedó igual." }, { headers: { "Cache-Control": "no-store" } });
}
