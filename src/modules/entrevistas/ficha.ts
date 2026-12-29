// Lo que la ficha de una persona muestra de sus entrevistas: cada turno que ha tenido, con su estado y su puntaje.
import "server-only";
import type { Fase } from "@/shared/config/fases";
import { inicioTurno, turnoDe, turnosDe } from "./agenda";
import { citaDe, configInicial, nombrePanel, type EstadoPersona } from "./config";
import { filaDe, presenciaDe, type Fila } from "./notas";
import { leerAgenda, leerNotas } from "./repository";
import { porPersona } from "./service";
import type { PaisSlug } from "@/shared/config/paises";

export type EntrevistaFicha = { n: number; codigo: string; panel: string; turno: string; cuando: string; estado: EstadoPersona; fila: Fila; asistio: string };
export async function entrevistasDe(id: string, pais: PaisSlug, fase: Fase | undefined, ahora = Date.now()): Promise<EntrevistaFicha[]> {
  const agenda = await leerAgenda(), c = agenda.config ?? configInicial(fase), turnos = turnosDe(agenda, c).get(id) ?? [];
  if (!turnos.length) return [];
  const notas = porPersona(await leerNotas({ persona: id }));
  return turnos.toReversed().map((t) => {
    const d = notas.get(`${t.j.n}|${t.p}|${id}`) ?? {}, a = inicioTurno(t), fila = filaDe(d, { empezo: ahora >= a, paso: ahora >= a + c.dur * 60_000 }), pre = presenciaDe(d);
    return { n: t.j.n, codigo: t.j.codigo, panel: nombrePanel(t.p), turno: turnoDe(t.j, t.p, t.s), cuando: citaDe(t.j.dia, t.hora, pais), estado: fila.estado, fila, asistio: pre === "si" ? "Asistió" : pre === "no" ? "No asistió" : "Sin marcar" };
  });
}
