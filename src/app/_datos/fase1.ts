// Lo que comparten las rutas de la fase 1: de dónde salen los datos, y el control de origen, sesión y permiso.
import "server-only";
import type { NextResponse } from "next/server";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import { puede } from "@/modules/auth/permisos";
import { registrarCambio, type UsuarioSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import type { Fuentes } from "@/modules/seleccion/fase1/service";
import { inscripciones, personas } from "./personas";

export const fuentesFase1: Fuentes = { inscripciones, personas };

/** Quién hace el cambio, o la respuesta de error. Un intento sin permiso queda registrado. */
export async function gestorFase1(req: Request, accion: string): Promise<{ usuario: UsuarioSesion } | { error: NextResponse }> {
  if (!mismoOrigen(req)) return { error: errorJson(403, "origen") };
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion;
  if (puede(sesion.usuario.rol, "gestionar_fase1")) return sesion;
  await registrarCambio(sesion.usuario, "fase1_denegado", accion, ipCliente(req));
  return { error: errorJson(403, "sin_permiso") };
}

/** El cambio ya quedó guardado con su autor: si falla esta segunda constancia, no se dice que falló el cambio. */
export async function constancia(req: Request, usuario: UsuarioSesion, accion: "fase1_criterios" | "fase1_simulada" | "fase1_decision" | "fase1_confirmada", detalle: string): Promise<void> {
  await registrarCambio(usuario, accion, detalle, ipCliente(req)).catch((e: unknown) =>
    console.error(`[fase 1] Se guardó, pero no quedó el registro de auditoría (${accion}):`, e instanceof Error ? e.name : "error"));
}

const MENSAJE: Record<string, string> = {
  confirmada: "La fase 1 ya está confirmada y no se puede cambiar.",
  conflicto: "Alguien hizo un cambio mientras tanto y no guardamos el tuyo. Recarga la página para ver lo último.",
  no_encontrado: "Esta persona no está en la simulación actual. Recarga la página.",
  alcance: "Para confirmar hay que tener los cuatro países a cargo.",
  sin_simulacion: "Primero hay que simular.",
  vieja: "La simulación quedó desactualizada. Simula otra vez antes de confirmar.",
  abiertos: "Las inscripciones todavía no terminan. Confirma cuando cierren todos los países.",
};
const ESTADO: Record<string, number> = { datos: 400, no_encontrado: 404, alcance: 403 };
const CODIGO = { 400: "datos_invalidos", 403: "sin_permiso", 404: "no_encontrado", 409: "conflicto" } as const;
export function falloFase1(r: { error: string; mensaje?: string }): NextResponse {
  const estado = (ESTADO[r.error] ?? 409) as keyof typeof CODIGO;
  return errorJson(estado, CODIGO[estado], { mensaje: r.mensaje ?? MENSAJE[r.error] });
}
