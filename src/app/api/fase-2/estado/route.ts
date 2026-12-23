// POST /api/fase-2/estado { token }: lo que muestra la página del postulante. Sin credenciales.
import type { NextResponse } from "next/server";
import { rutaFase2, Token } from "@/app/_datos/fase2";
import { personas } from "@/app/_datos/personas";
import { verFase2 } from "@/modules/seleccion/fase2/postulante";

export async function POST(req: Request): Promise<NextResponse> {
  return rutaFase2(req, { token: Token }, ({ token }) => verFase2(personas, token));
}
