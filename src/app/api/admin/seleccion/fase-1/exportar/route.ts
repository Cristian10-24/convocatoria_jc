// GET /api/admin/seleccion/fase-1/exportar?formato=xlsx|csv y los filtros de la pantalla. Solo administración.
import { NextResponse } from "next/server";
import { ipCliente } from "@/shared/http/peticion";
import { fuentesFase1 } from "@/app/_datos/fase1";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { resultadoCsv, resultadoXlsx } from "@/modules/seleccion/fase1/exportar";
import { leerFiltrosFase1 } from "@/modules/seleccion/fase1/filtros";
import { resultadoParaExportar } from "@/modules/seleccion/fase1/service";

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const sesion = await exigirApi(req, "exportar");
  if ("error" in sesion) return sesion.error;
  const p = new URL(req.url).searchParams;
  const formato = p.get("formato") === "csv" ? "csv" : "xlsx";
  const f = leerFiltrosFase1(Object.fromEntries(p));
  const filas = await resultadoParaExportar(fuentesFase1, alcanceDe(sesion.usuario), f);
  // La búsqueda puede ser un nombre o un documento: solo se registra que la hubo.
  const filtros = [f.pais, f.ciudad, f.decision && `decisión=${f.decision}`, f.motivo && `motivo=${f.motivo}`, f.mano && "a mano", f.q && "con búsqueda"].filter(Boolean).join(", ");
  await registrarExportacion(sesion.usuario, `fase 1, resultado; formato=${formato}; filas=${filas.length}; filtros=${filtros || "ninguno"}`, ipCliente(req));
  const cuerpo = formato === "csv" ? resultadoCsv(filas) : new Uint8Array(await resultadoXlsx(filas));
  return new NextResponse(cuerpo, {
    headers: {
      "Content-Type": formato === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="fase-1-resultado-${new Date().toISOString().slice(0, 10)}.${formato}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
