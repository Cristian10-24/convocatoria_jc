// Historial de cambios de los países: lo que hizo cada persona y lo que pasó solo, por fecha. Los cambios automáticos no
// se guardan (nada se ejecuta en ese momento): se deducen de lo que estaba programado en cada tramo.
import { aLocal, faseDe, fechaHora, proximoCambio, type Programacion } from "@/shared/config/calendario";
import type { PaisSlug } from "@/shared/config/paises";
import { FASES, filasDeCambio, textoDeCambio } from "./textos";

export type Movimiento = { pais: PaisSlug; en: number; quien: string | null; cambio: string };
type Cambio = { en: Date; por: string; antes: Programacion; despues: Programacion };

/** Del más antiguo al más reciente. `quien` es null en los automáticos. */
export function movimientosDe(pais: PaisSlug, cambios: readonly Cambio[], ahora: number): Movimiento[] {
  const salida: Movimiento[] = [];
  cambios.forEach((c, i) => {
    const en = c.en.getTime();
    salida.push({ pais, en, quien: c.por, cambio: textoDeCambio(filasDeCambio(c.antes, c.despues, pais, en)) });
    const fin = cambios[i + 1]?.en.getTime() ?? ahora;
    let desde = en;
    for (let p = proximoCambio(c.despues, pais, desde); p && p.en <= fin; p = proximoCambio(c.despues, pais, desde)) {
      const [a, d] = [faseDe(c.despues, pais, desde), faseDe(c.despues, pais, p.en)];
      salida.push({ pais, en: p.en, quien: null, cambio: `Estado: ${FASES[a].nombre} → ${FASES[d].nombre}.` });
      desde = p.en;
    }
  });
  return salida;
}

/** Fecha y hora de Colombia, igual para todos los países: así el historial se lee en orden. */
export const fechaMovimiento = (ms: number): string => fechaHora(aLocal(ms, "col"));
