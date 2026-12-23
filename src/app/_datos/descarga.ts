// Respuesta con un archivo de Excel o CSV para descargar. Nunca queda en memorias intermedias.
import "server-only";
import { NextResponse } from "next/server";

export type Formato = "xlsx" | "csv";
export const formatoDe = (p: URLSearchParams): Formato => (p.get("formato") === "csv" ? "csv" : "xlsx");
export function descargar(nombre: string, formato: Formato, cuerpo: string | Buffer): NextResponse {
  return new NextResponse(typeof cuerpo === "string" ? cuerpo : new Uint8Array(cuerpo), {
    headers: {
      "Content-Type": formato === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nombre}-${new Date().toISOString().slice(0, 10)}.${formato}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
