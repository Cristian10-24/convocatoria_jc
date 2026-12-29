// GET /api/admin/seleccion/final?id=…: el detalle de una persona, según lo que el rol puede ver.
// POST { accion, revision, … }: un cambio. El servidor calcula otra vez el resultado antes de guardar.
import { NextResponse } from "next/server";
import { constanciaFinal, falloFinal, fuenteFinal, gestorFinal, permisosFinal } from "@/app/_datos/final";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirApi } from "@/modules/auth/servidor";
import { AccionFinal } from "@/modules/final/acciones";
import { cambiar, verPersona } from "@/modules/final/service";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";

const NO_GUARDAR = { headers: { "Cache-Control": "no-store" } };

export async function GET(req: Request): Promise<NextResponse> {
  const s = await exigirApi(req, "ver_inscritos");
  if ("error" in s) return s.error;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{24}$/.test(id)) return errorJson(400, "datos_invalidos");
  const p = await verPersona(fuenteFinal, alcanceDe(s.usuario), id);
  return p ? NextResponse.json(p, NO_GUARDAR) : errorJson(404, "no_encontrado", { mensaje: "Esta persona ya no está en la selección final. Recarga la página." });
}

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFinal(req);
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, AccionFinal);
  if ("error" in cuerpo) return cuerpo.error;
  const a = cuerpo.datos, r = await cambiar(fuenteFinal, alcanceDe(g.usuario), permisosFinal(g.usuario.rol), g.usuario, a);
  if (!r.ok) {
    if (r.error === "sin_permiso") await constanciaFinal(req, g.usuario, "final_denegado", a.accion);
    return falloFinal(r);
  }
  await constanciaFinal(req, g.usuario, a.accion === "confirmar" ? "final_confirmada" : a.accion === "reabrir" ? "final_reabierta" : "final_cambio", r.cambio);
  return NextResponse.json({ ok: true, aviso: r.aviso }, NO_GUARDAR);
}
