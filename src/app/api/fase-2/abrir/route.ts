// POST /api/fase-2/abrir { token }: anota que la persona abrió la prueba.
import type { NextResponse } from "next/server";
import { rutaFase2, Token } from "@/app/_datos/fase2";
import { personas } from "@/app/_datos/personas";
import { abrirPrueba } from "@/modules/seleccion/fase2/postulante";

export async function POST(req: Request): Promise<NextResponse> {
  return rutaFase2(req, { token: Token }, async ({ token }) => ((await abrirPrueba(personas, token)) ? { ok: true } : { ok: false, error: "enlace" }));
}
