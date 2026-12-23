// Lo que comparten las rutas del panel de la fase 2: control de origen, sesión y permiso, constancia y mensajes de error.
import "server-only";
import type { NextResponse } from "next/server";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import type { Permiso } from "@/modules/auth/config/roles";
import { puede } from "@/modules/auth/permisos";
import { registrarCambio, type UsuarioSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import type { Fuentes } from "@/modules/seleccion/fase2/service";
import { inscripciones, personas } from "./personas";

export const fuentesFase2: Fuentes = { inscripciones, personas };

/** Quién hace el cambio, o la respuesta de error. Un intento sin permiso queda registrado. */
export async function gestorFase2(req: Request, accion: string, permiso: Extract<Permiso, "gestionar_fase2" | "gestionar_accesos"> = "gestionar_fase2"): Promise<{ usuario: UsuarioSesion } | { error: NextResponse }> {
  if (!mismoOrigen(req)) return { error: errorJson(403, "origen") };
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion;
  if (puede(sesion.usuario.rol, permiso)) return sesion;
  await registrarCambio(sesion.usuario, "fase2_denegado", accion, ipCliente(req));
  return { error: errorJson(403, "sin_permiso") };
}

type Accion = "fase2_importada" | "fase2_deshecha" | "fase2_valoracion" | "fase2_regla" | "fase2_simulada" | "fase2_decision" | "fase2_confirmada";
/** El cambio ya quedó guardado con su autor: si falla esta segunda constancia, no se dice que falló el cambio. */
export async function constancia2(req: Request, usuario: UsuarioSesion, accion: Accion, detalle: string): Promise<void> {
  await registrarCambio(usuario, accion, detalle, ipCliente(req)).catch((e: unknown) =>
    console.error(`[fase 2] Se guardó, pero no quedó el registro de auditoría (${accion}):`, e instanceof Error ? e.name : "error"));
}

const MENSAJE: Record<string, string> = {
  confirmada: "La fase 2 ya está confirmada y no se puede cambiar.",
  conflicto: "Alguien hizo un cambio mientras tanto y no guardamos el tuyo. Recarga la página para ver lo último.",
  no_encontrado: "Esta persona no está en la fase 2. Recarga la página.",
  sin_respuestas: "Esta persona todavía no ha enviado sus respuestas.",
  alcance: "Para confirmar hay que tener los cuatro países a cargo.",
  sin_simulacion: "Primero hay que simular.",
  vieja: "La simulación quedó desactualizada. Simula otra vez antes de confirmar.",
  abierta: "El plazo de la fase 2 todavía no termina. Confirma cuando termine.",
  sin_revisar: "Hay respuestas sin revisar de personas que cumplen lo demás. Revísalas antes de confirmar.",
};
const ESTADO: Record<string, number> = { datos: 400, no_encontrado: 404, alcance: 403 };
const CODIGO = { 400: "datos_invalidos", 403: "sin_permiso", 404: "no_encontrado", 409: "conflicto" } as const;
export function falloFase2(r: { error: string; mensaje?: string }): NextResponse {
  const estado = (ESTADO[r.error] ?? 409) as keyof typeof CODIGO;
  return errorJson(estado, CODIGO[estado], { mensaje: r.mensaje ?? MENSAJE[r.error] });
}
