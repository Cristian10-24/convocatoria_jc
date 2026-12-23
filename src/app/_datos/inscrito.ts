// Lo que comparten las rutas de la ficha de una persona: control de origen, sesión y permiso, y que la inscripción esté en
// los países de quien pide. Fuera de ellos responde 404, igual que si no existiera.
import "server-only";
import type { NextResponse } from "next/server";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import type { Permiso } from "@/modules/auth/config/roles";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import { registrarCambio, type UsuarioSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { buscarInscripcion } from "@/modules/inscripcion/panel/consultas";
import type { Inscripcion } from "@/modules/inscripcion/repository";

export async function gestorFicha(req: Request, id: string, permiso: Extract<Permiso, "editar_inscritos" | "comentar" | "reenviar_correos">): Promise<{ usuario: UsuarioSesion; doc: Inscripcion } | { error: NextResponse }> {
  if (!mismoOrigen(req)) return { error: errorJson(403, "origen") };
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion;
  const { usuario } = sesion;
  if (!puede(usuario.rol, permiso)) {
    await registrarCambio(usuario, "inscrito_denegado", permiso, ipCliente(req));
    return { error: errorJson(403, "sin_permiso", { mensaje: "Tu usuario no tiene permiso para hacer esto." }) };
  }
  const doc = await buscarInscripcion(alcanceDe(usuario), id);
  return doc ? { usuario, doc } : { error: errorJson(404, "no_encontrado", { mensaje: "Esta inscripción ya no existe. Vuelve a la lista." }) };
}

/** El cambio ya quedó guardado con su autor: si falla esta segunda constancia, no se dice que falló el cambio. */
export async function constanciaFicha(req: Request, usuario: UsuarioSesion, accion: "inscrito_editado" | "inscrito_comentado" | "inscrito_correo", detalle: string): Promise<void> {
  await registrarCambio(usuario, accion, detalle, ipCliente(req)).catch((e: unknown) =>
    console.error(`[ficha] Se guardó, pero no quedó el registro de auditoría (${accion}):`, e instanceof Error ? e.name : "error"));
}
