// El recorrido de una persona por las fases, con su resultado en cada una, para su ficha. Mientras una fase no se confirma,
// aquí no se dice si pasa: todavía puede cambiar.
import "server-only";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { diaCorto, estadoFase, FASE_1, FASE_2, type Fase } from "@/shared/config/fases";
import type { PaisSlug } from "@/shared/config/paises";
import { formatoNumero } from "./fase1/config";
import { maximoPosible, textoMotivo } from "./fase1/criterios";
import { decisionesVigentes, leerFase1, leerResultado } from "./fase1/repository";
import { reservados, type AlcanceSensible } from "./fase1/service";
import { leerFase2 } from "./fase2/estado";
import { ESTADO_AVANCE } from "./fase2/filtros";
import { minimoDe } from "./fase2/regla";
import { leerCorreo } from "./fase2/repository";
import { verPersonaFase2, type DetalleFase2, type Fuentes } from "./fase2/service";

/** ok: pasó. no: no pasó. curso: está en esa fase. espera: falta decidir. nada: no ha llegado o no llegó. */
export type EstadoPaso = "ok" | "no" | "curso" | "espera" | "nada";
export type Paso = { id: string; nombre: string; estado: EstadoPaso; resultado: string; puntos?: string; motivo?: string; fecha?: string; quien?: string };
export type Recorrido = {
  pasos: Paso[];
  /** Fase en la que terminó su participación. */
  fuera: { fase: string; motivo: string; quien: string; fecha: string } | null;
  /** Último paso al que llegó. null: solo se inscribió. */
  actual: Paso | null;
  /** null: no llegó a la fase 2. `minimo`: el de su ciudad, si ya se definió. */
  fase2: (DetalleFase2 & { minimo: number | null; correoAcceso: { en: number; estado: "enviado" | "fallido" } | null }) | null;
};

/** Lo que decidió la selección final, cuando la ciudad ya está confirmada. */
export type ResultadoFinal = {
  grupo: "sel" | "esp" | "bajo"; por: string; en: number;
  /** Lo que pasó después con su cupo. `paso`: el de la fase de contratos, si tiene o tuvo un cupo. */
  despues?: { cupo: "con" | "perdido" | "espera" | "sin"; deLista: boolean; motivo?: string; por?: string; en?: number; paso?: Pick<Paso, "estado" | "resultado" | "motivo" | "fecha" | "quien"> };
};
const cuando = (ms: number) => fechaHora(aLocal(ms, "col"));
/** "Fase 1: filtro y puntaje" → "Fase 1" */
export const nombreCorto = (nombre: string): string => nombre.split(":")[0]!.trim();

export async function recorridoDe(fuentes: Fuentes, alcance: AlcanceSensible, persona: { id: string; pais: PaisSlug; lugar: string }, todas: readonly Fase[], final: ResultadoFinal | null = null, ahora = Date.now()): Promise<Recorrido> {
  const fases = todas.filter((f) => f.activa), [f1, f2] = await Promise.all([leerFase1(), leerFase2()]);
  const s1 = f1.simulacion, c1 = f1.confirmada, c2 = f2.confirmada;
  const [r1, manos, correo, d] = await Promise.all([s1 && c1 ? leerResultado(s1.id, persona.id) : null, decisionesVigentes(f1), c1 ? leerCorreo(persona.id) : null, c1 ? verPersonaFase2(fuentes, alcance, persona.id, new Date(ahora)) : null]);
  const pasos: Paso[] = [];
  let fuera: Recorrido["fuera"] = null, sigue = true, cerca = false;

  for (const f of fases) {
    const p = { id: f.id, nombre: nombreCorto(f.nombre) }, estado = estadoFase(f, ahora);
    const antes = estado === "programada" || estado === "sin_fechas", desde = f.inicio && antes ? { fecha: `Desde el ${diaCorto(f.inicio)}` } : {};
    if (!sigue) { pasos.push({ ...p, estado: "nada", resultado: fuera ? "No llegó a esta fase" : "Todavía no empieza", ...(fuera ? {} : desde) }); continue; }
    if (f.id === FASE_1) {
      if (!c1 || !s1) {
        pasos.push({ ...p, estado: antes ? "nada" : "espera", resultado: antes ? "Todavía no empieza" : "Sin confirmar", ...desde });
        sigue = false;
      } else if (!r1) {
        pasos.push({ ...p, estado: "nada", resultado: "No participó" });
        sigue = false;
      } else {
        const mano = manos.get(persona.id), pasa = mano ? Boolean(mano.pasa) : r1.pasa, max = maximoPosible(s1.ajustes.criterios);
        const motivo = mano ? `Cambiado a mano: ${mano.motivo}` : pasa ? "" : textoMotivo(r1, s1.ajustes, reservados(s1, alcance));
        const quien = mano?.por ?? c1.por, fecha = cuando((mano?.en ?? c1.en).getTime());
        pasos.push({ ...p, estado: pasa ? "ok" : "no", resultado: pasa ? "Pasa" : "No pasa", ...(max ? { puntos: `${formatoNumero.format(r1.puntos)} de ${formatoNumero.format(max)}` } : {}), ...(motivo ? { motivo } : {}), fecha, quien });
        if (!pasa) { fuera = { fase: "la fase 1", motivo, quien, fecha }; sigue = false; }
      }
    } else if (f.id === FASE_2) {
      const r = d?.resultado, puntos = d && d.puntos !== null ? { puntos: `${formatoNumero.format(d.puntos)} de 100` } : {};
      if (!d) {
        pasos.push({ ...p, estado: "nada", resultado: "No participó" });
        sigue = false;
      } else if (!c2 || !r) {
        const [e, resultado] = antes ? (["nada", "Todavía no empieza"] as const) : estado === "terminada" || c2 ? (["espera", "Sin confirmar"] as const)
          : (["curso", d.estado === "completo" ? "Completa, sin decidir" : ESTADO_AVANCE[d.estado].nombre] as const);
        pasos.push({ ...p, estado: e, resultado, ...puntos, ...(e === "curso" ? { fecha: `Cierra el ${diaCorto(f.fin!)}` } : desde) });
        sigue = false;
      } else {
        const motivo = r.mano ? `Cambiado a mano: ${r.mano.motivo}` : r.pasa ? "" : r.motivo, quien = r.mano?.por ?? c2.por, fecha = cuando(r.mano?.en ?? c2.en.getTime());
        pasos.push({ ...p, estado: r.pasa ? "ok" : "no", resultado: r.pasa ? "Pasa" : "No pasa", ...puntos, ...(motivo ? { motivo } : {}), fecha, quien });
        cerca = r.pasa;
        if (!r.pasa) { fuera = { fase: "la fase 2", motivo, quien, fecha }; sigue = false; }
      }
    } else if (final && cerca && (f.tipo === "entrevista" || f.tipo === "final")) {
      const { grupo, por: quien } = final, fecha = cuando(final.en), motivo = "No llegó a la nota mínima de entrevista";
      if (grupo === "bajo") {
        pasos.push({ ...p, estado: "no", resultado: "No pasa", motivo, fecha, quien });
        fuera = { fase: "las entrevistas", motivo, quien, fecha }; sigue = false;
      } else if (f.tipo === "entrevista") pasos.push({ ...p, estado: "ok", resultado: "Pasa", fecha, quien });
      else {
        const x = final.despues, tuvo = grupo === "sel" || x?.deLista, cuandoFue = x?.en ? cuando(x.en) : fecha, por = x?.por ?? quien;
        if (tuvo) pasos.push({ ...p, estado: "ok", resultado: "Con cupo", ...(x?.deLista ? { motivo: "Recibió un cupo de la lista de espera" } : {}), fecha, quien });
        else if (x?.cupo === "sin" || x?.cupo === "perdido") {
          const m = x.motivo ?? "Los cupos de su ciudad ya se asignaron";
          pasos.push({ ...p, estado: "no", resultado: x.cupo === "sin" ? "Sin cupo" : "Rechazó el cupo", motivo: m, fecha: cuandoFue, quien: por });
          fuera = { fase: "la selección final", motivo: m, quien: por, fecha: cuandoFue };
        } else pasos.push({ ...p, estado: "espera", resultado: "En lista de espera", fecha, quien });
        sigue = Boolean(tuvo && x?.paso);
      }
    } else if (f.tipo === "contrato" && final?.despues?.paso) {
      const x = final.despues;
      pasos.push({ ...p, ...x.paso! });
      if (x.cupo === "perdido") fuera = { fase: "los contratos", motivo: x.motivo ?? "", quien: x.por ?? "", fecha: x.en ? cuando(x.en) : "" };
      sigue = false;
    } else {
      // De la fase que sigue a la 2 se sabe quién llegó, pero no su resultado hasta que se confirme la selección final.
      const [e, resultado] = antes ? (["nada", "Todavía no empieza"] as const) : estado === "terminada" ? (["espera", "Sin confirmar"] as const) : (["curso", "Está en esta fase"] as const);
      pasos.push({ ...p, estado: e, resultado, ...(e === "curso" ? { fecha: `Hasta el ${diaCorto(f.fin!)}` } : desde) });
      if (cerca) sigue = false;
    }
  }
  const regla = f2.simulacion?.regla ?? f2.regla;
  return {
    pasos, fuera, actual: pasos.findLast((p) => p.estado !== "nada") ?? null,
    fase2: d ? { ...d, minimo: regla ? minimoDe(regla, persona.lugar) : null, correoAcceso: correo && d.correo && (correo.estado === "enviado" || correo.estado === "fallido") ? { en: (correo.enviadoEn ?? correo.actualizadoEn).getTime(), estado: correo.estado } : null } : null,
  };
}
