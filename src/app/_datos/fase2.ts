// Lo que comparten las rutas públicas de la fase 2: control de origen, cuerpo y respuestas de error. El permiso firmado va en
// el cuerpo, nunca en la dirección.
import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";

const ERROR = { enlace: [410, "enlace"], limite: [429, "limite"], cerrada: [409, "cerrada"], correo: [503, "correo"], datos: [400, "datos_invalidos"] } as const;
type Resultado = { ok: true } | { ok: false; error: keyof typeof ERROR };

export const Token = z.string().min(10).max(400);

export async function rutaFase2<T extends z.ZodRawShape>(req: Request, forma: T, hacer: (datos: z.infer<z.ZodObject<T>>) => Promise<Resultado>): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const cuerpo = await leerCuerpo(req, z.object(forma));
  if ("error" in cuerpo) return cuerpo.error;
  try {
    const r = await hacer(cuerpo.datos);
    if (r.ok) return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
    const [estado, codigo] = ERROR[r.error];
    return errorJson(estado, codigo);
  } catch (e) {
    console.error("[fase 2] Falló la página del postulante:", e instanceof Error ? e.name : "error");
    return errorJson(500, "interno");
  }
}
