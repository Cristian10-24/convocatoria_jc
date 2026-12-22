// GET /api/admin/seleccion/accesos/lista?quienes=sin|todas&formato=xlsx|csv&datos=pais,ciudad: lista de la fase 2 para crear
// los usuarios de la prueba. Solo administración; sin repetidas y sin credenciales. Cada descarga queda registrada.
import { NextResponse } from "next/server";
import { ipCliente } from "@/shared/http/peticion";
import { personas } from "@/app/_datos/personas";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { EXTRAS } from "@/modules/seleccion/accesos/config";
import { listaCsv, listaXlsx } from "@/modules/seleccion/accesos/lista";
import { personasParaLista, registrarDescarga } from "@/modules/seleccion/accesos/service";

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const sesion = await exigirApi(req, "gestionar_accesos");
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  const p = new URL(req.url).searchParams;
  const formato = p.get("formato") === "csv" ? "csv" : "xlsx";
  const quienes = p.get("quienes") === "todas" ? "todas" : "sin";
  const pedidos = (p.get("datos") ?? "").split(",");
  const extras = EXTRAS.filter((e) => pedidos.includes(e));

  const lista = await personasParaLista(personas, alcanceDe(usuario), quienes);
  // Primero la constancia: sin registro no hay descarga.
  await registrarExportacion(usuario, `fase 2, lista para accesos; formato=${formato}; quienes=${quienes}; filas=${lista.length}; datos=${extras.join(",") || "básicos"}`, ipCliente(req));
  const cuerpo = formato === "csv" ? listaCsv(lista, extras) : new Uint8Array(await listaXlsx(lista, extras));
  await registrarDescarga(usuario, lista.length);
  return new NextResponse(cuerpo, {
    headers: {
      "Content-Type": formato === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="fase-2-accesos-${new Date().toISOString().slice(0, 10)}.${formato}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
