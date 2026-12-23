// POST /api/admin/seleccion/fase-2/decision { id, pasa, motivo }: cambia a mano la decisión de una persona de un país
// asignado. `pasa: null` vuelve a la decisión del sistema.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia2, falloFase2, gestorFase2 } from "@/app/_datos/fase2panel";
import { alcanceDe } from "@/modules/auth/permisos";
import { decidirFase2 } from "@/modules/seleccion/fase2/service";

const Cuerpo = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/), pasa: z.boolean().nullable(), motivo: z.string().max(500).default("") });

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFase2(req, "decisión a mano");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  const { id, pasa, motivo } = cuerpo.datos;
  const r = await decidirFase2(alcanceDe(g.usuario), g.usuario, { inscripcion: id, pasa, motivo });
  if (!r.ok) return falloFase2(r);
  // El motivo es texto libre y puede tener datos personales: queda con la decisión, no en la auditoría.
  await constancia2(req, g.usuario, "fase2_decision", `inscripción ${id}: ${pasa === null ? "vuelve a la del sistema" : pasa ? "pasa" : "no pasa"}`);
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
