// POST /api/fase-2/respuestas { token, a, b, enviar }: guarda lo escrito o lo entrega.
import type { NextResponse } from "next/server";
import { rutaFase2, Token } from "@/app/_datos/fase2";
import { personas } from "@/app/_datos/personas";
import { z } from "zod";
import { MAX_RESPUESTA } from "@/modules/seleccion/fase2/config";
import { responder } from "@/modules/seleccion/fase2/postulante";

const Respuesta = z.string().max(MAX_RESPUESTA);

export async function POST(req: Request): Promise<NextResponse> {
  return rutaFase2(req, { token: Token, a: Respuesta, b: Respuesta, enviar: z.boolean() }, ({ token, a, b, enviar }) => responder(personas, token, { a, b }, enviar));
}
