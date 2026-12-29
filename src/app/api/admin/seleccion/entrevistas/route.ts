// POST /api/admin/seleccion/entrevistas { accion, revision, … }: un cambio en la agenda. Se valida y se calcula otra vez aquí.
import { NextResponse } from "next/server";
import { constanciaEntrevistas, falloEntrevistas, fuenteEntrevistas, gestorEntrevistas } from "@/app/_datos/entrevistas";
import { alcanceDe } from "@/modules/auth/permisos";
import { AccionAgenda } from "@/modules/entrevistas/acciones";
import { cambiarAgenda } from "@/modules/entrevistas/service";
import { leerCuerpo } from "@/shared/http/peticion";

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorEntrevistas(req, "agenda", "organizar_entrevistas");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, AccionAgenda);
  if ("error" in cuerpo) return cuerpo.error;
  if (cuerpo.datos.accion === "configurar") {
    const c = await gestorEntrevistas(req, "configuración", "configurar_entrevistas");
    if ("error" in c) return c.error;
  }
  const r = await cambiarAgenda(fuenteEntrevistas, alcanceDe(g.usuario), g.usuario, cuerpo.datos);
  if (!r.ok) return falloEntrevistas(r);
  await constanciaEntrevistas(req, g.usuario, "entrevistas_agenda", r.cambio);
  return NextResponse.json({ ok: true, aviso: r.aviso, ...(r.n ? { n: r.n } : {}) }, { headers: { "Cache-Control": "no-store" } });
}
