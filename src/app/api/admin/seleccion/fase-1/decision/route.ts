// POST /api/admin/seleccion/fase-1/decision { id, pasa, motivo }: cambia a mano la decisión de una persona de un país
// asignado. `pasa: null` vuelve a la decisión del sistema.
import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpo } from "@/shared/http/peticion";
import { constancia, falloFase1, gestorFase1 } from "@/app/_datos/fase1";
import { alcanceDe } from "@/modules/auth/permisos";
import { decidir } from "@/modules/seleccion/fase1/service";

const Cuerpo = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/), pasa: z.boolean().nullable(), motivo: z.string().max(500).default("") });

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorFase1(req, "decisión a mano");
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, Cuerpo);
  if ("error" in cuerpo) return cuerpo.error;
  const { id, pasa, motivo } = cuerpo.datos;
  const r = await decidir(alcanceDe(g.usuario), g.usuario, { inscripcion: id, pasa, motivo });
  if (!r.ok) return falloFase1(r);
  // El motivo es texto libre y puede tener datos personales: queda con la decisión, no en la auditoría.
  await constancia(req, g.usuario, "fase1_decision", `inscripción ${id}: ${pasa === null ? "vuelve a la del sistema" : pasa ? "pasa" : "no pasa"}`);
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
