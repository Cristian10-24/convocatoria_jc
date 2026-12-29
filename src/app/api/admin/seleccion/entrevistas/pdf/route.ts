// GET /api/admin/seleccion/entrevistas/pdf?n=&que=jor|pan|uno&panel=&puesto=: las hojas para calificar en papel.
import { NextResponse } from "next/server";
import { archivo, constanciaEntrevistas, fuenteEntrevistas, numero } from "@/app/_datos/entrevistas";
import { alcanceDe } from "@/modules/auth/permisos";
import { exigirApi } from "@/modules/auth/servidor";
import { nombrePanel } from "@/modules/entrevistas/config";
import { hojasEquipo, leerQue } from "@/modules/entrevistas/imprimir";
import { pdfDeHojas } from "@/modules/entrevistas/pdf";
import { errorJson } from "@/shared/http/peticion";

export async function GET(req: Request): Promise<NextResponse> {
  const s = await exigirApi(req, "organizar_entrevistas");
  if ("error" in s) return s.error;
  const q = new URL(req.url).searchParams, r = await hojasEquipo(fuenteEntrevistas, alcanceDe(s.usuario), numero(q.get("n")), leerQue(Object.fromEntries(q)));
  if (!r?.hojas.length) return errorJson(404, "no_encontrado");
  await constanciaEntrevistas(req, s.usuario, "entrevistas_agenda", `descargó ${r.hojas.length} hojas para calificar de ${r.j.codigo}`);
  const nombre = `Hojas ${r.j.codigo}${r.q.que === "jor" ? "" : ` ${nombrePanel(r.q.panel)}`}`;
  return archivo(pdfDeHojas(r.hojas, nombre), "application/pdf", `${nombre}.pdf`);
}
