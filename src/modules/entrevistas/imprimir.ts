// Qué hojas de papel se piden y con qué datos salen.
import "server-only";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { configInicial, esPuesto, MAX_PANELES, nombreDe, type Jornada, type Puesto } from "./config";
import { armarHoja, hojasDe, type Hoja, type QueImprimir } from "./hoja";
import { lugarDelJurado, textoCambios, type FuenteJurado } from "./jurado";
import { leerAgenda, leerSenales } from "./repository";
import { contexto, hojasViejas, jornadaEn, nombreJurado, type Alcance, type Fuente } from "./service";

export type Impresion = { j: Jornada; hojas: Hoja[]; q: QueImprimir; aviso: { vieja: number; textos: string[] } | null };
export function leerQue(p: Record<string, string | string[] | undefined>): QueImprimir {
  const panel = Number(p.panel), puesto = p.puesto;
  return { que: p.que === "pan" || p.que === "uno" ? p.que : "jor", panel: Number.isInteger(panel) && panel >= 0 && panel < MAX_PANELES ? panel : 0, puesto: esPuesto(puesto) ? puesto : "cap" };
}
const sello = (ahora: number) => fechaHora(aLocal(ahora, "col"));

/** Para el equipo que organiza: una hoja, un panel o la jornada completa. */
export async function hojasEquipo(fuente: Fuente, alcance: Alcance, n: number, pedida: QueImprimir, ahora = Date.now()): Promise<Impresion | null> {
  const c = await contexto(fuente, ahora), j = jornadaEn(c, alcance, n);
  if (!j || !c.personas) return null;
  const q = { ...pedida, panel: Math.min(pedida.panel, j.paneles.length - 1) }, hojas = hojasDe(j, q).map(({ p, puesto }) => armarHoja(j, p, puesto, c.w.config, c.personas!, (u) => nombreJurado(c, u), sello(ahora)));
  const viejas = q.que === "jor" ? [] : hojasViejas(c, j, q.panel), vieja = viejas.length ? Math.min(...viejas.map((x) => x.v)) : 0;
  return { j, hojas, q, aviso: vieja ? { vieja, textos: textoCambios(j.paneles[q.panel]!, vieja, j, q.panel, (id) => { const x = c.personas!.get(id); return x ? nombreDe(x) : "Una persona"; }) } : null };
}
/** Para el jurado: solo su hoja. */
export async function hojaJurado(f: FuenteJurado, yo: string, n: number, ahora = Date.now()): Promise<(Impresion & { puesto: Puesto }) | null> {
  const [agenda, fase] = await Promise.all([leerAgenda(), f.fase()]), j = agenda.jornadas?.find((x) => x.n === n), l = j && lugarDelJurado(j, yo);
  if (!j || !l) return null;
  const [gente, jurados, senales] = await Promise.all([f.porIds([...l.panel.turnos.flat(), ...l.panel.cambios.flatMap((c) => c.id ?? [])]), f.jurados(l.panel.equipo[l.puesto]), leerSenales({ jornada: n, panel: l.p })]);
  const personas = new Map(gente.map((x) => [x.id, x])), vieja = senales.find((s) => s.puesto === l.puesto)?.impresa?.v ?? l.panel.v, q: QueImprimir = { que: "uno", panel: l.p, puesto: l.puesto };
  return {
    j, q, puesto: l.puesto, hojas: [armarHoja(j, l.p, l.puesto, agenda.config ?? configInicial(fase), personas, (u) => jurados.find((x) => x.id === u)?.nombre ?? "", sello(ahora))],
    aviso: vieja < l.panel.v ? { vieja, textos: textoCambios(l.panel, vieja, j, l.p, (id) => { const x = personas.get(id); return x ? nombreDe(x) : "Una persona"; }) } : null,
  };
}
