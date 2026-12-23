// POST /api/admin/seleccion/accesos: carga del archivo con usuario, contraseña y enlace (solo administración). Tres pasos
// sobre el mismo archivo: `leer` (columnas), `revisar` (qué entra y qué no) e `importar`. Entre pasos el archivo se queda en
// el navegador: el servidor no guarda nada hasta importar, y entonces lo guarda cifrado. No envía correos.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import { personas } from "@/app/_datos/personas";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { registrarCambio } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { ERROR_ARCHIVO, MAX_ARCHIVO } from "@/modules/seleccion/accesos/config";
import { IMPEDIMENTO } from "@/modules/seleccion/fase2/config";
import { importarArchivo, leerColumnas, RelacionZ, revisarArchivo } from "@/modules/seleccion/accesos/service";

export const maxDuration = 60;

const Relacion = z.string().max(2000).transform((t, ctx): unknown => { try { return JSON.parse(t); } catch { ctx.addIssue("La relación no es válida."); return z.NEVER; } }).pipe(RelacionZ);
const Campos = z.discriminatedUnion("paso", [
  z.object({ paso: z.literal("leer"), relacion: Relacion.optional() }),
  z.object({ paso: z.literal("revisar"), relacion: Relacion, ya: z.enum(["dejar", "cambiar"]) }),
  z.object({ paso: z.literal("importar"), relacion: Relacion, ya: z.enum(["dejar", "cambiar"]), huella: z.string().max(100) }),
]);

const responder = (cuerpo: object) => NextResponse.json(cuerpo, { headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion.error;
  const { usuario } = sesion;
  if (!puede(usuario.rol, "gestionar_accesos")) {
    await registrarCambio(usuario, "accesos_denegado", "importar", ipCliente(req));
    return errorJson(403, "sin_permiso");
  }
  if (Number(req.headers.get("content-length") ?? "0") > MAX_ARCHIVO + 64 * 1024) return errorJson(413, "muy_grande", { mensaje: ERROR_ARCHIVO.muy_grande });
  const forma = await req.formData().catch(() => null);
  const archivo = forma?.get("archivo");
  if (!forma || !(archivo instanceof File)) return errorJson(400, "datos_invalidos");
  const campos = Campos.safeParse(Object.fromEntries([...forma].filter(([, v]) => typeof v === "string")));
  if (!campos.success) return errorJson(400, "datos_invalidos", { mensaje: campos.error.issues[0]?.message });
  if (archivo.size > MAX_ARCHIVO) return errorJson(413, "muy_grande", { mensaje: ERROR_ARCHIVO.muy_grande });
  const datos = Buffer.from(await archivo.arrayBuffer());
  const c = campos.data;
  const alcance = alcanceDe(usuario);

  if (c.paso === "importar") {
    const r = await importarArchivo(personas, alcance, usuario, { datos, archivo: archivo.name, relacion: c.relacion, ya: c.ya, huella: c.huella });
    if (!r.ok) return fallo(r);
    // Ya quedó guardada con su autor: si falla esta segunda constancia, no se dice que falló la importación.
    await registrarCambio(usuario, "accesos_importados", `importación ${r.numero}; personas=${r.personas}; quien ya tenía=${c.ya}`, ipCliente(req)).catch((e: unknown) =>
      console.error("[accesos] Se importó, pero no quedó el registro de auditoría:", e instanceof Error ? e.name : "error"));
    return responder(r);
  }
  const r = c.paso === "leer" ? await leerColumnas(datos, c.relacion) : await revisarArchivo(personas, alcance, datos, c.relacion, c.ya);
  return r.ok ? responder(r) : fallo(r);
}

function fallo(r: { error: "archivo"; mensaje: string } | { error: "columnas" | "sin_clave" | "conflicto" | "nada" | "confirmada" }): NextResponse {
  if (r.error === "archivo") return errorJson(400, "datos_invalidos", { mensaje: r.mensaje });
  if (r.error === "sin_clave") return errorJson(503, "no_disponible");
  if (r.error === "confirmada") return errorJson(400, "datos_invalidos", { mensaje: IMPEDIMENTO.confirmada });
  if (r.error === "conflicto") return errorJson(409, "conflicto");
  return errorJson(400, "datos_invalidos", { mensaje: r.error === "nada" ? "Ninguna fila se puede importar." : "Revisa las columnas elegidas." });
}
