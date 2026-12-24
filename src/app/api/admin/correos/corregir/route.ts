// POST /api/admin/correos/corregir: cambia la dirección de alguien a quien no le salió el correo (solo administración). Cambia
// también en su inscripción, con las mismas reglas y el mismo historial de la ficha.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";
import { CLAVE } from "@/shared/correos/plantillas";
import { correoValido, normalizarCorreo } from "@/shared/validation/correo";
import { alcanceDe } from "@/modules/auth/permisos";
import { buscarFallido } from "@/modules/correos/service";
import { buscarInscripcion } from "@/modules/inscripcion/panel/consultas";
import { editarInscripcion } from "@/modules/inscripcion/panel/editar";
import { constanciaCorreos, falloCorreos, fuenteCorreos, gestorCorreos } from "@/app/_datos/correos";

const Cuerpo = z.object({ clave: z.string().regex(CLAVE), id: z.string().regex(/^[0-9a-f]{24}$/), correo: z.string().max(200) }).strict();
export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorCorreos(req, "corregir");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  const { clave, id } = cuerpo.datos, correo = normalizarCorreo(cuerpo.datos.correo);
  if (!correoValido(correo)) return errorJson(400, "datos_invalidos", { mensaje: "Escribe un correo válido." });
  const x = await buscarFallido(fuenteCorreos(), clave, id), doc = x && (await buscarInscripcion(alcanceDe(g.usuario), id));
  if (!x || !doc) return falloCorreos({ error: "no_encontrado", mensaje: "Este correo ya salió o ya no está en la lista. Recarga la página." });
  if (x.para.toLowerCase() === correo) return errorJson(400, "datos_invalidos", { mensaje: "Es la misma dirección que falló." });
  const r = await editarInscripcion(doc, { edicion: doc.edicion ?? 0, datos: { [x.campo]: correo } }, g.usuario);
  if (!r.ok) return r.error === "conflicto" ? falloCorreos({ error: "conflicto", mensaje: "Alguien cambió esta inscripción mientras tanto. Recarga la página." }) : errorJson(400, "datos_invalidos", { mensaje: Object.values(r.errores)[0] ?? "Escribe un correo válido." });
  await constanciaCorreos(req, g.usuario, "correos_corregido", x.radicado);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
