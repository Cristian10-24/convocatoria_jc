// GET /api/admin/seleccion/entrevistas/exportar?n=&panel=: el Excel de un panel, con las hojas de siempre. Solo administración.
import { NextResponse } from "next/server";
import { archivo, fuenteEntrevistas, numero } from "@/app/_datos/entrevistas";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { nombrePanel } from "@/modules/entrevistas/config";
import { excelDePanel } from "@/modules/entrevistas/exportar";
import { contexto, jornadaEn } from "@/modules/entrevistas/service";
import { errorJson, ipCliente } from "@/shared/http/peticion";

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const s = await exigirApi(req, "exportar");
  if ("error" in s) return s.error;
  const q = new URL(req.url).searchParams, p = Number(q.get("panel") ?? 0), c = await contexto(fuenteEntrevistas), j = jornadaEn(c, alcanceDe(s.usuario), numero(q.get("n")));
  if (!j?.paneles[p]) return errorJson(404, "no_encontrado");
  await registrarExportacion(s.usuario, `entrevistas; jornada=${j.codigo}; panel=${p + 1}; personas=${j.paneles[p].turnos.flat().length}`, ipCliente(req));
  return archivo(new Uint8Array(await excelDePanel(c, j, p)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${j.codigo} ${nombrePanel(p)}.xlsx`);
}
