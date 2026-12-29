// Conecta las entrevistas con la selección, las inscripciones y los usuarios (un módulo no importa de otro: se unen aquí).
import "server-only";
import { NextResponse } from "next/server";
import { leerFases } from "@/shared/convocatoria/fases";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import type { Permiso, Rol } from "@/modules/auth/config/roles";
import { puede } from "@/modules/auth/permisos";
import { listarUsuarios, registrarCambio, type UsuarioSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import type { Persona } from "@/modules/entrevistas/config";
import type { FuenteJurado } from "@/modules/entrevistas/jurado";
import type { Fuente } from "@/modules/entrevistas/service";
import { estudiosPorIds, leerLugares } from "@/modules/inscripcion/panel/paraSeleccion";
import { leerFase2 } from "@/modules/seleccion/fase2/estado";
import { enFase } from "@/modules/seleccion/participantes";
import { personas } from "./personas";

async function porIds(ids: string[]): Promise<Persona[]> {
  const unicos = [...new Set(ids)], [lista, repetidas, estudios] = await Promise.all([personas.porIds(unicos), personas.repetidas(unicos), estudiosPorIds(unicos)]);
  return lista.map((p) => { const e = estudios.get(p.id); return { id: p.id, radicado: p.radicado, nombres: p.nombres, apellidos: p.apellidos, pais: p.pais, ciudad: p.ciudad, lugar: p.lugar, correo: p.correo, celular: p.whatsapp, colegio: e?.institucion ?? "", grado: e?.grado ?? "", egresado: Boolean(e?.egresado), repetida: repetidas.has(p.id) }; });
}
const fase = async () => { const { fases } = await leerFases(); return fases.find((f) => f.tipo === "entrevista" && f.activa); };
const lugares = async () => (await leerLugares()).lista;
const jurados: Fuente["jurados"] = async (ids) => {
  const estos = new Set(ids);
  return (await listarUsuarios()).filter((u) => u.rol === "jurado" || estos.has(u.id)).map((u) => ({ id: u.id, nombre: u.nombre, correo: u.correo ?? "", activo: u.activo && u.rol === "jurado" }));
};

export const fuenteEntrevistas: Fuente = {
  fase, jurados, lugares,
  personas: async () => ((await leerFase2()).confirmada?.lista ? porIds(await enFase(3)) : null),
};
export const fuenteJurado: FuenteJurado = { fase, jurados, lugares, porIds };

export const permisosEntrevistas = (rol: Rol) => ({ organiza: puede(rol, "organizar_entrevistas"), configura: puede(rol, "configurar_entrevistas"), usuarios: puede(rol, "gestionar_usuarios"), exporta: puede(rol, "exportar") });

/** Quién hace el cambio, o la respuesta de error. Un intento sin permiso queda registrado. */
export async function gestorEntrevistas(req: Request, accion: string, permiso: Extract<Permiso, `${string}_entrevistas`>): Promise<{ usuario: UsuarioSesion } | { error: NextResponse }> {
  if (!mismoOrigen(req)) return { error: errorJson(403, "origen") };
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion;
  if (puede(sesion.usuario.rol, permiso)) return sesion;
  await registrarCambio(sesion.usuario, "entrevistas_denegado", accion, ipCliente(req));
  return { error: errorJson(403, "sin_permiso", { mensaje: "Tu usuario no tiene permiso para hacer esto." }) };
}
/** El cambio ya quedó guardado: si falla esta segunda constancia, no se dice que falló el cambio. */
export async function constanciaEntrevistas(req: Request, usuario: UsuarioSesion, accion: "entrevistas_agenda" | "entrevistas_nota", detalle: string): Promise<void> {
  await registrarCambio(usuario, accion, detalle, ipCliente(req)).catch((e: unknown) =>
    console.error(`[entrevistas] Se guardó, pero no quedó el registro de auditoría (${accion}):`, e instanceof Error ? e.name : "error"));
}
export function falloEntrevistas(r: { error: "conflicto" | "no_encontrado" | "datos"; mensaje: string }): NextResponse {
  return r.error === "datos" ? errorJson(400, "datos_invalidos", { mensaje: r.mensaje }) : errorJson(r.error === "conflicto" ? 409 : 404, r.error, { mensaje: r.mensaje });
}
export const numero = (v: string | null | undefined): number => (v && /^\d{1,6}$/.test(v) ? Number(v) : 0);
export function archivo(datos: Uint8Array, tipo: string, nombre: string): NextResponse {
  const simple = nombre.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "");
  return new NextResponse(new Uint8Array(datos), { headers: { "Content-Type": tipo, "Content-Disposition": `attachment; filename="${simple}"; filename*=UTF-8''${encodeURIComponent(nombre)}`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
