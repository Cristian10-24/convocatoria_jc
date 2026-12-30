// Conecta la selección final con las entrevistas, la fase 2 y las inscripciones (un módulo no importa de otro: se unen aquí).
import "server-only";
import type { NextResponse } from "next/server";
import { leerFases } from "@/shared/convocatoria/fases";
import { errorJson, ipCliente, mismoOrigen } from "@/shared/http/peticion";
import { puede } from "@/modules/auth/permisos";
import { registrarCambio, type UsuarioSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { hayTramite } from "@/modules/contratos/service";
import { yaAvisadas } from "@/modules/correos/repository";
import { nombreDe } from "@/modules/entrevistas/config";
import { contexto, filaEn, ultimoTurno } from "@/modules/entrevistas/service";
import type { Candidato } from "@/modules/final/calculo";
import type { Fuente, Permisos, Resultado } from "@/modules/final/service";
import { leerFormularios } from "@/modules/inscripcion/formulario/leer";
import { leerLugares, preguntasDeFinal, respuestasDeFinal } from "@/modules/inscripcion/panel/paraSeleccion";
import { puntajes } from "@/modules/seleccion/fase2/avance";
import { fuenteContratos } from "./contratos";
import { fuenteEntrevistas } from "./entrevistas";

/**
 * Quien no tuvo entrevista (faltó o nunca tuvo turno) no participa. A quien le falta una nota, o tiene una nota o su asistencia por revisar, sí se le
 * espera: su puntaje todavía puede cambiar.
 */
const gente: Fuente["gente"] = async () => {
  const c = await contexto(fuenteEntrevistas);
  if (!c.personas) return null;
  const vivas = [...c.personas.values()].filter((p) => !p.repetida), sinEntrevista: Record<string, number> = {}, porRevisar = new Set(c.leidas.filter((n) => n.pendientes.some((x) => x.campo !== "com" && x.campo !== "dis")).map((n) => `${n.jornada}|${n.persona}`));
  const con = vivas.flatMap((p) => {
    const t = ultimoTurno(c, p.id), fila = t && filaEn(c, t, p.id);
    const duda = t && porRevisar.has(`${t.j.n}|${p.id}`);
    if (!t || !fila || (fila.estado === "no" && !duda)) { sinEntrevista[p.lugar] = (sinEntrevista[p.lugar] ?? 0) + 1; return []; }
    return [{ p, entrevista: fila.estado === "ok" && !duda ? fila.promedio : null }];
  });
  const [puntos, respuestas] = await Promise.all([puntajes(), respuestasDeFinal(con.map((x) => x.p.id))]);
  return {
    sinEntrevista,
    candidatos: con.map(({ p, entrevista }): Candidato => {
      const r = respuestas.get(p.id);
      return { id: p.id, radicado: p.radicado, nombre: nombreDe(p), pais: p.pais, lugar: p.lugar, ciudad: p.ciudad, fechaNacimiento: r?.fechaNacimiento ?? "", nota: r?.nota ?? null, prueba: puntos.get(p.id)?.puntos ?? null, entrevista, valores: r?.valores ?? {} };
    }),
  };
};

export const fuenteFinal: Fuente = {
  gente,
  fases: async () => { const { fases } = await leerFases(), de = (tipo: string) => fases.find((f) => f.tipo === tipo && f.activa); return { entrevistas: de("entrevista"), final: de("final") }; },
  preguntas: async () => preguntasDeFinal(await leerFormularios()),
  lugares: async () => (await leerLugares()).lista,
  avisadas: async (ids) => (await yaAvisadas(ids)) || (await hayTramite(fuenteContratos, ids)),
};
export const permisosFinal = (rol: string): Permisos => ({ gestiona: puede(rol, "gestionar_final"), reabre: puede(rol, "reabrir_final") });

/** Quién hace el cambio, o la respuesta de error. Un intento sin permiso queda registrado. */
export async function gestorFinal(req: Request): Promise<{ usuario: UsuarioSesion } | { error: NextResponse }> {
  if (!mismoOrigen(req)) return { error: errorJson(403, "origen") };
  const sesion = await exigirApi(req);
  if ("error" in sesion) return sesion;
  if (puede(sesion.usuario.rol, "gestionar_final")) return sesion;
  await registrarCambio(sesion.usuario, "final_denegado", "cambio", ipCliente(req));
  return { error: errorJson(403, "sin_permiso", { mensaje: "Tu usuario no tiene permiso para hacer esto." }) };
}
/** El cambio ya quedó guardado: si falla esta segunda constancia, no se dice que falló el cambio. */
export async function constanciaFinal(req: Request, usuario: UsuarioSesion, accion: "final_cambio" | "final_confirmada" | "final_reabierta" | "final_denegado", detalle: string): Promise<void> {
  await registrarCambio(usuario, accion, detalle, ipCliente(req)).catch((e: unknown) =>
    console.error(`[selección final] Se guardó, pero no quedó el registro de auditoría (${accion}):`, e instanceof Error ? e.name : "error"));
}
export function falloFinal(r: Extract<Resultado, { ok: false }>): NextResponse {
  const [estado, codigo] = r.error === "datos" ? ([400, "datos_invalidos"] as const) : r.error === "sin_permiso" ? ([403, "sin_permiso"] as const) : r.error === "conflicto" ? ([409, "conflicto"] as const) : ([404, "no_encontrado"] as const);
  return errorJson(estado, codigo, { mensaje: r.mensaje });
}
