// Conecta los contratos con la selección final, las inscripciones y los comentarios de la ficha (un módulo no importa de otro: se
// unen aquí).
import "server-only";
import type { NextResponse } from "next/server";
import { leerFases } from "@/shared/convocatoria/fases";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import { puede } from "@/modules/auth/permisos";
import { registrarCambio, type UsuarioSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import type { Fuente, Permisos, Persona, Resultado } from "@/modules/contratos/service";
import { agregarComentario, comentariosDe } from "@/modules/ficha/comentarios";
import { confirmadas } from "@/modules/final/service";
import { leerFormularios } from "@/modules/inscripcion/formulario/leer";
import { acudientesPorIds, leerLugares, preguntasDeFinal } from "@/modules/inscripcion/panel/paraSeleccion";
import { personas } from "./personas";

export const fuenteContratos: Fuente = {
  confirmadas: async () => confirmadas(preguntasDeFinal(await leerFormularios())),
  lugares: async () => (await leerLugares()).lista,
  async personas(ids) {
    const [l, acudientes] = await Promise.all([personas.porIds(ids), acudientesPorIds(ids)]);
    return new Map(l.map((p): [string, Persona] => {
      const a = acudientes.get(p.id);
      return [p.id, {
        id: p.id, radicado: p.radicado, nombre: `${p.nombres} ${p.apellidos}`.trim(), nombres: p.nombres, pais: p.pais, correo: p.correo, telefono: p.whatsapp, fechaNacimiento: p.fechaNacimiento, documento: p.documento,
        acudiente: a ? { nombre: `${a.nombre} ${a.apellidos}`.trim(), correo: a.correo, telefono: a.telefono, relacion: a.relacion } : null,
      }];
    }));
  },
  hasta: async () => (await leerFases()).fases.find((f) => f.tipo === "contrato" && f.activa)?.fin ?? null,
  seguimiento: comentariosDe,
  comentar: agregarComentario,
};
export const permisosContratos = (rol: string): Permisos => ({ cupos: puede(rol, "gestionar_contratos"), plantillas: puede(rol, "configurar_contratos"), comenta: puede(rol, "comentar") });

/** Quién hace el cambio, o la respuesta de error. */
export async function gestorContratos(req: Request): Promise<{ usuario: UsuarioSesion; permisos: Permisos } | { error: NextResponse }> {
  if (!mismoOrigen(req)) return { error: errorJson(403, "origen") };
  const sesion = await exigirApi(req, "ver_inscritos");
  return "error" in sesion ? sesion : { usuario: sesion.usuario, permisos: permisosContratos(sesion.usuario.rol) };
}
type AccionAuditada = "contratos_plantilla" | "contratos_cupo" | "contratos_unido" | "contratos_whatsapp" | "contratos_denegado";
/** El cambio ya quedó guardado: si falla esta segunda constancia, no se dice que falló el cambio. */
export async function constanciaContratos(req: Request, usuario: UsuarioSesion, accion: AccionAuditada, detalle: string): Promise<void> {
  await registrarCambio(usuario, accion, detalle, ipCliente(req)).catch((e: unknown) =>
    console.error(`[contratos] Se guardó, pero no quedó el registro de auditoría (${accion}):`, e instanceof Error ? e.name : "error"));
}
export function falloContratos(r: Extract<Resultado, { ok: false }>): NextResponse {
  const [estado, codigo] = ({ datos: [400, "datos_invalidos"], conflicto: [409, "conflicto"], no_encontrado: [404, "no_encontrado"], sin_permiso: [403, "sin_permiso"], servicio: [503, "no_disponible"] } as const)[r.error];
  return errorJson(estado, codigo, { mensaje: r.mensaje });
}
