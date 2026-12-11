// GET /api/admin/incompletas/exportar?<filtros>: Excel de las inscripciones incompletas (datos de contacto). Exige
// "exportar"; alcance por país en el servidor; celdas sanitizadas; queda en la auditoría.
import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { ipCliente } from "@/shared/http/peticion";
import { celdaSegura } from "@/shared/security/exportacion";
import { alcanceDe } from "@/modules/auth/permisos";
import { registrarExportacion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { listarIncompletas } from "@/modules/inscripcion/borradores/service";
import { leerFiltrosIncompletas } from "@/modules/inscripcion/borradores/filtros";

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const sesion = await exigirApi(req, "exportar");
  if ("error" in sesion) return sesion.error;
  const url = new URL(req.url);
  const filtros = leerFiltrosIncompletas(Object.fromEntries(url.searchParams));
  const filas = await listarIncompletas(alcanceDe(sesion.usuario), filtros, 20_000);
  await registrarExportacion(sesion.usuario, `incompletas: filas=${filas.length}; ${url.searchParams.toString() || "sin filtros"}`, ipCliente(req));

  const libro = new ExcelJS.Workbook();
  libro.creator = "Convocatoria Jóvenes creaTIvos";
  const hoja = libro.addWorksheet("Incompletas", { views: [{ state: "frozen", ySplit: 1 }] });
  hoja.columns = [
    { header: "Nombre", key: "nombre", width: 30 }, { header: "Correo", key: "correo", width: 32 }, { header: "WhatsApp", key: "whatsapp", width: 18 },
    { header: "País", key: "pais", width: 12 }, { header: "Sede", key: "sede", width: 14 }, { header: "Último paso", key: "paso", width: 22 },
    { header: "Última actividad", key: "actividad", width: 20 }, { header: "Campaña", key: "campana", width: 20 },
    { header: "Recordatorios", key: "recordatorios", width: 14 }, { header: "No quiere recordatorios", key: "baja", width: 22 },
  ];
  hoja.getRow(1).font = { bold: true };
  for (const f of filas) {
    hoja.addRow({
      nombre: celdaSegura(f.nombre), correo: celdaSegura(f.correo), whatsapp: celdaSegura(f.whatsapp ?? ""), pais: NOMBRE_PAIS[f.pais], sede: celdaSegura(f.sede ?? ""),
      paso: celdaSegura(f.ultimoPasoNombre), actividad: f.ultimaActividad, campana: celdaSegura(f.campana ?? ""), recordatorios: f.recordatorios, baja: f.noRecordar ? "Sí" : "No",
    });
  }
  hoja.getColumn("actividad").numFmt = "yyyy-mm-dd hh:mm";
  const archivo = Buffer.from(await libro.xlsx.writeBuffer());
  return new NextResponse(new Uint8Array(archivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="incompletas-jc-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
