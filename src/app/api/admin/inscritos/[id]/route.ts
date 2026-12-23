// PUT /api/admin/inscritos/<id> { edicion, datos }: corrige datos de identidad y contacto (solo administración). El valor
// anterior queda en la inscripción; la auditoría guarda solo qué campos cambiaron, sin los datos.
import { NextResponse } from "next/server";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";
import { constanciaFicha, gestorFicha } from "@/app/_datos/inscrito";
import { CuerpoEdicion, editarInscripcion } from "@/modules/inscripcion/panel/editar";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const g = await gestorFicha(req, (await params).id, "editar_inscritos");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, CuerpoEdicion);
  if ("error" in cuerpo) return cuerpo.error;
  const r = await editarInscripcion(g.doc, cuerpo.datos, g.usuario);
  if (!r.ok) return r.error === "conflicto" ? errorJson(409, "conflicto", { mensaje: "Alguien cambió estos datos mientras tanto y no guardamos los tuyos. Recarga la página para ver lo último." }) : errorJson(400, "datos_invalidos", { errores: r.errores });
  if (r.campos.length) await constanciaFicha(req, g.usuario, "inscrito_editado", `${g.doc.radicado}; ${r.campos.join(", ")}`);
  return NextResponse.json({ ok: true, campos: r.campos }, { headers: { "Cache-Control": "no-store" } });
}
