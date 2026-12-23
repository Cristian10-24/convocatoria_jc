// GET /api/admin/seleccion/fase-2/exportar?formato=xlsx|csv y los filtros de la pantalla. Solo administración.
import type { NextResponse } from "next/server";
import { ipCliente } from "@/shared/http/peticion";
import { descargar, formatoDe } from "@/app/_datos/descarga";
import { fuentesFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { aCsv, aXlsx, COLUMNAS_RESULTADO } from "@/modules/seleccion/fase2/exportar";
import { leerFiltrosFase2 } from "@/modules/seleccion/fase2/filtros";
import { resultadoFase2ParaExportar } from "@/modules/seleccion/fase2/service";

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const sesion = await exigirApi(req, "exportar");
  if ("error" in sesion) return sesion.error;
  const p = new URL(req.url).searchParams, formato = formatoDe(p), f = leerFiltrosFase2(Object.fromEntries(p));
  const filas = await resultadoFase2ParaExportar(fuentesFase2, alcanceDe(sesion.usuario), f);
  // La búsqueda puede ser un nombre o un documento: solo se registra que la hubo.
  const filtros = [f.pais, f.ciudad, f.decision && `decisión=${f.decision}`, f.motivo && `motivo=${f.motivo}`, f.mano && "a mano", f.q && "con búsqueda"].filter(Boolean).join(", ");
  await registrarExportacion(sesion.usuario, `fase 2, resultado; formato=${formato}; filas=${filas.length}; filtros=${filtros || "ninguno"}`, ipCliente(req));
  return descargar("fase-2-resultado", formato, formato === "csv" ? aCsv(COLUMNAS_RESULTADO, filas) : await aXlsx("Resultado", COLUMNAS_RESULTADO, filas));
}
