// GET /api/admin/seleccion/fase-2/respuestas?cuales=por|todas&formato=xlsx|csv&datos=edad,pais: respuestas a las dos preguntas,
// para analizarlas por fuera. Solo administración. Sin datos personales, salvo los que se marquen; la descarga queda
// registrada.
import type { NextResponse } from "next/server";
import { ipCliente } from "@/shared/http/peticion";
import { descargar, formatoDe } from "@/app/_datos/descarga";
import { fuentesFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { guardarDescarga } from "@/modules/seleccion/accesos/repository";
import { DATOS_PERSONA, leerPreguntas } from "@/modules/seleccion/fase2/config";
import { aCsv, aXlsx, columnasRespuestas } from "@/modules/seleccion/fase2/exportar";
import { respuestasParaExportar } from "@/modules/seleccion/fase2/service";

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const sesion = await exigirApi(req, "gestionar_accesos");
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion, p = new URL(req.url).searchParams, formato = formatoDe(p);
  const cuales = p.get("cuales") === "todas" ? "todas" : "por", pedidos = (p.get("datos") ?? "").split(",");
  const datos = DATOS_PERSONA.filter((d) => pedidos.includes(d));
  const lista = await respuestasParaExportar(fuentesFase2, alcanceDe(usuario), cuales);
  // Primero la constancia: sin registro no hay descarga.
  await registrarExportacion(usuario, `fase 2, respuestas; formato=${formato}; cuáles=${cuales}; filas=${lista.length}; datos de la persona=${datos.join(",") || "ninguno"}`, ipCliente(req));
  const columnas = columnasRespuestas(datos, leerPreguntas("tu") ?? lista[0]?.preguntas ?? []);
  const cuerpo = formato === "csv" ? aCsv(columnas, lista) : await aXlsx("Respuestas", columnas, lista);
  await guardarDescarga(usuario, lista.length, "respuestas");
  return descargar("fase-2-respuestas", formato, cuerpo);
}
