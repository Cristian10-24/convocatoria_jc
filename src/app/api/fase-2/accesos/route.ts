// POST /api/fase-2/accesos { token }: envía otra vez el usuario y la contraseña al correo registrado.
import type { NextResponse } from "next/server";
import { rutaFase2, Token } from "@/app/_datos/fase2";
import { personas } from "@/app/_datos/personas";
import { pedirAccesos } from "@/modules/seleccion/fase2/postulante";

export const maxDuration = 30;

export async function POST(req: Request): Promise<NextResponse> {
  return rutaFase2(req, { token: Token }, ({ token }) => pedirAccesos(personas, token));
}
