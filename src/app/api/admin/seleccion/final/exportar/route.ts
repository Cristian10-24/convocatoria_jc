// GET /api/admin/seleccion/final/exportar?formato=xlsx|csv&ciudad=col|bogota. Sin ciudad, todas. Solo administración.
import type { NextResponse } from "next/server";
import { descargar, formatoDe } from "@/app/_datos/descarga";
import { fuenteFinal } from "@/app/_datos/final";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { aCsv, aXlsx, lineasDe } from "@/modules/final/exportar";
import { leerFiltros } from "@/modules/final/filtros";
import { contexto, misCiudades } from "@/modules/final/service";
import { ipCliente } from "@/shared/http/peticion";

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const sesion = await exigirApi(req, "exportar");
  if ("error" in sesion) return sesion.error;
  const p = new URL(req.url).searchParams, formato = formatoDe(p), { ciudad } = leerFiltros(Object.fromEntries(p));
  const c = await contexto(fuenteFinal), lineas = lineasDe(c, misCiudades(c, alcanceDe(sesion.usuario)).filter((x) => !ciudad || x.lugar.id === ciudad));
  await registrarExportacion(sesion.usuario, `selección final; formato=${formato}; filas=${lineas.length}; ciudad=${ciudad ?? "todas"}`, ipCliente(req));
  return descargar("seleccion-final", formato, formato === "csv" ? aCsv(lineas) : await aXlsx(lineas));
}
