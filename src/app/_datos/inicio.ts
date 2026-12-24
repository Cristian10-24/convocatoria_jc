// Reúne lo que muestra «Inicio» (un módulo no importa de otro: se unen aquí, en `app`). Todo sale limitado a los países de
// la persona; los permisos deciden qué tareas se le proponen.
import "server-only";
import { entorno } from "@/shared/config/env";
import { faseDe } from "@/shared/config/calendario";
import { leerFases } from "@/shared/convocatoria/fases";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import type { UsuarioSesion } from "@/modules/auth/service";
import { armarInicio, type VistaInicio } from "@/modules/inicio/armar";
import { contarCorreosSinEnviar } from "@/modules/inscripcion/correo/service";
import { leerFiltrosDuplicados } from "@/modules/inscripcion/panel/filtrosDuplicados";
import { inscritosPorLugar } from "@/modules/inscripcion/panel/paraSeleccion";
import { listarDuplicados } from "@/modules/inscripcion/panel/revision";
import { vistaPaises } from "@/modules/paises/service";
import { resumenSeleccion } from "@/modules/seleccion/resumen";
import { inscripciones, personas } from "./personas";

export async function datosInicio(u: UsuarioSesion, ahora = Date.now()): Promise<VistaInicio> {
  const alcance = alcanceDe(u), duplicados = puede(u.rol, "decidir_duplicados");
  const [vista, { fases }, seleccion, inscritos, correos] = await Promise.all([
    vistaPaises(ahora), leerFases(), resumenSeleccion({ inscripciones, personas }, alcance, ahora), inscritosPorLugar(alcance.paises),
    contarCorreosSinEnviar(entorno().CONVOCATORIA_ID, alcance.paises),
  ]);
  // Es lo más pesado de calcular, y con la fase 1 confirmada ya no cambia nada: solo se busca cuando sirve.
  const dup = duplicados && seleccion.fase1.confirmada === "no" ? await listarDuplicados(alcance, leerFiltrosDuplicados({})) : null;
  return armarInicio({
    ahora, fases, inscritos, correos, ...seleccion, duplicados: dup?.porRevisar ?? 0, paises: vista.paises.map((p) => p.pais).filter((p) => alcance.paises.includes(p)),
    lugares: (await inscripciones.lugares()).filter((l) => alcance.paises.includes(l.pais)),
    programacion: vista.paises.map((p) => ({ pais: p.pais, programacion: p.programacion, fase: faseDe(p.programacion, p.pais, ahora) })),
    puede: {
      fase1: puede(u.rol, "gestionar_fase1"), fase2: puede(u.rol, "gestionar_fase2"), accesos: puede(u.rol, "gestionar_accesos"), correos: puede(u.rol, "reenviar_correos"),
      paises: puede(u.rol, "configurar_convocatoria"), duplicados,
    },
  });
}
