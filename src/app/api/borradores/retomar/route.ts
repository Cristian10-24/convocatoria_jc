// POST /api/borradores/retomar: con un enlace firmado y vigente (7 días) devuelve los datos de contacto del borrador
// para precargar el formulario. Sin firma válida no devuelve nada (conocer el id no alcanza).
import { NextResponse } from "next/server";
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";
import { errorJson, ipCliente, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { consumir } from "@/shared/security/rateLimit";
import { datosParaRetomar } from "@/modules/inscripcion/borradores/service";

const Cuerpo = z.object({ token: z.string().max(400), pais: z.enum(PAISES) });

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const limite = await consumir("retomar", ipCliente(req), 30);
    if (!limite.permitido) return errorJson(429, "limite");
    const datos = await datosParaRetomar(cuerpo.datos.token, cuerpo.datos.pais);
    if (!datos) return errorJson(410, "enlace");
    return NextResponse.json({ datos }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[borradores] No se pudo retomar:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
