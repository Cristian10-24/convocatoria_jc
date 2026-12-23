// POST /api/fase-2/enlace { token }: envía un enlace nuevo a la página. Acepta un enlace vencido.
import type { NextResponse } from "next/server";
import { rutaFase2, Token } from "@/app/_datos/fase2";
import { personas } from "@/app/_datos/personas";
import { pedirEnlace } from "@/modules/seleccion/fase2/postulante";

export async function POST(req: Request): Promise<NextResponse> {
  return rutaFase2(req, { token: Token }, ({ token }) => pedirEnlace(personas, token));
}
