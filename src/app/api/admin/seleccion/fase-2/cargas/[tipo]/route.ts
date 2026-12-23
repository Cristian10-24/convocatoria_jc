// POST /api/admin/seleccion/fase-2/cargas/<resultados|valoraciones>: sube los puntajes de la prueba o las valoraciones de las
// respuestas (solo administración). Tres pasos sobre el mismo archivo: `leer`, `revisar` e `importar`. No se guarda nada
// hasta importar.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson } from "@/shared/http/peticion";
import { constancia2, falloFase2, gestorFase2 } from "@/app/_datos/fase2panel";
import { personas } from "@/app/_datos/personas";
import { alcanceDe } from "@/modules/auth/permisos";
import { ERROR_ARCHIVO, MAX_ARCHIVO } from "@/modules/seleccion/accesos/config";
import { esTipoArchivo } from "@/modules/seleccion/fase2/archivos";
import { importarArchivo2, leerArchivo, RelacionArchivoZ, revisarArchivo2 } from "@/modules/seleccion/fase2/subir";

export const maxDuration = 60;

const Relacion = z.string().max(2000).transform((t, ctx): unknown => { try { return JSON.parse(t); } catch { ctx.addIssue("La relación no es válida."); return z.NEVER; } }).pipe(RelacionArchivoZ);
const Opcion = z.string().max(20);
const Campos = z.discriminatedUnion("paso", [
  z.object({ paso: z.literal("leer"), relacion: Relacion.optional() }),
  z.object({ paso: z.literal("revisar"), relacion: Relacion, opcion: Opcion }),
  z.object({ paso: z.literal("importar"), relacion: Relacion, opcion: Opcion, huella: z.string().max(100) }),
]);
const responder = (cuerpo: object) => NextResponse.json(cuerpo, { headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request, { params }: { params: Promise<{ tipo: string }> }): Promise<NextResponse> {
  const { tipo } = await params;
  if (!esTipoArchivo(tipo)) return errorJson(404, "no_encontrado");
  const g = await gestorFase2(req, `importar ${tipo}`, "gestionar_accesos");
  if ("error" in g) return g.error;
  if (Number(req.headers.get("content-length") ?? "0") > MAX_ARCHIVO + 64 * 1024) return errorJson(413, "muy_grande", { mensaje: ERROR_ARCHIVO.muy_grande });
  const forma = await req.formData().catch(() => null), archivo = forma?.get("archivo");
  if (!forma || !(archivo instanceof File)) return errorJson(400, "datos_invalidos");
  const campos = Campos.safeParse(Object.fromEntries([...forma].filter(([, v]) => typeof v === "string")));
  if (!campos.success) return errorJson(400, "datos_invalidos", { mensaje: "Revisa las columnas elegidas." });
  if (archivo.size > MAX_ARCHIVO) return errorJson(413, "muy_grande", { mensaje: ERROR_ARCHIVO.muy_grande });
  const datos = Buffer.from(await archivo.arrayBuffer()), c = campos.data, alcance = alcanceDe(g.usuario);

  if (c.paso === "leer") {
    const r = await leerArchivo(tipo, datos, c.relacion);
    return r.ok ? responder(r) : falloFase2(r);
  }
  if (c.paso === "revisar") {
    const r = await revisarArchivo2(tipo, personas, alcance, { datos, relacion: c.relacion, opcion: c.opcion });
    return r.ok ? responder(r) : falloFase2(r);
  }
  const r = await importarArchivo2(tipo, personas, alcance, g.usuario, { datos, relacion: c.relacion, opcion: c.opcion, archivo: archivo.name, huella: c.huella });
  if (!r.ok) return falloFase2(r);
  await constancia2(req, g.usuario, "fase2_importada", `${tipo}, importación ${r.numero}; personas=${r.personas}; opción=${c.opcion}`);
  return responder(r);
}
