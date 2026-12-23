// POST /api/admin/seleccion/fase-2/valoracion { id, cumple, motivo }: dice a mano si las respuestas de una persona cumplen.
// Devuelve la siguiente persona sin revisar, para seguir con ella.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia2, falloFase2, fuentesFase2, gestorFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe } from "@/modules/auth/permisos";
import { MAX_MOTIVO } from "@/modules/seleccion/fase2/archivos";
import { revisarPersona, siguienteSinRevisar } from "@/modules/seleccion/fase2/service";

const Cuerpo = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/), cumple: z.boolean(), motivo: z.string().max(MAX_MOTIVO).default("") });

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFase2(req, "revisar respuestas");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  const { id, cumple, motivo } = cuerpo.datos, alcance = alcanceDe(g.usuario);
  const r = await revisarPersona(fuentesFase2, alcance, g.usuario, { inscripcion: id, cumple, motivo });
  if (!r.ok) return falloFase2(r);
  await constancia2(req, g.usuario, "fase2_valoracion", `${r.radicado}: ${cumple ? "cumple" : "no cumple"}`);
  return NextResponse.json({ ok: true, siguiente: await siguienteSinRevisar(fuentesFase2.personas, alcance, id) }, { headers: { "Cache-Control": "no-store" } });
}
