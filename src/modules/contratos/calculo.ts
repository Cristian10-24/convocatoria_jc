// En qué va una ciudad ya confirmada: quién tiene el cupo, en qué va su contrato y quién lo recibiría. Funciones puras.
import { falta, METAS, type Estado, type Meta } from "./config";
import type { Lectura } from "./firma";

export type Fila = { id: string; total: number } & Record<Meta, boolean>;
type Marca = { por: string; usuarioId: string; en: Date };
/** El cupo de `de` pasó a `a`. */
export type Paso = Marca & { de: string; a: string; /** Se pasó sin conexión a ZapSign: por qué, según quien lo revisó allá. */ motivo?: string };
export type Movimientos = { pasos: Paso[]; /** No aceptaron el cupo cuando se les ofreció. */ no: Record<string, Marca> };
export const SIN_MOVIMIENTOS: Movimientos = { pasos: [], no: {} };
/** Lo que confirmó la selección final. */
export type Confirmada = { cupos: Record<Meta, number>; sel: Fila[]; esp: Fila[] };
export type EnPapel = Pick<Lectura, "participante" | "acudiente" | "rechazado">;

/** Un menor de edad nunca queda «Firmado» con una sola firma. */
export function estadoContrato(d: EnPapel | undefined, menor: boolean): Estado {
  if (!d) return "por";
  if (d.rechazado) return "rec";
  if (!d.participante.firmadoEn) return "env";
  return (menor || d.acudiente) && !d.acudiente?.firmadoEn ? "una" : "fir";
}

export type Titular = { f: Fila; estado: Estado; /** El de su contrato, aunque ya se venciera o pasara su cupo. */ real: Estado; /** De quién recibió el cupo. */ recibio?: Paso; /** A quién pasó. */ paso?: Paso; /** Se acabó el plazo y no se sabe si alcanzó a firmar. */ duda?: true };
export type Situacion = {
  titulares: Titular[]; /** Conservan el cupo. */ activos: Titular[]; q: number; /** Toda la lista de espera, menos quien ya recibió un cupo. */ espera: Fila[]; /** Sin quienes no lo aceptaron. */ disponibles: Fila[];
  cuenta: Record<Estado, number>; /** Rechazados y vencidos: sus cupos están por pasar. */ porPasar: number; completa: boolean;
};
/**
 * `limite`: el final de la fase de contratos. Quien recibió su cupo después no se vence.
 * `sabe`: ZapSign se leyó después de ese final. Si no, alguien pudo firmar a tiempo sin que el panel lo sepa: nadie se da por vencido.
 */
export function situacion(c: Confirmada, m: Movimientos, real: (id: string) => Estado, limite: number | null, ahora: number, sabe = true): Situacion {
  const espera = new Map(c.esp.map((f) => [f.id, f])), dejo = new Map(m.pasos.map((p) => [p.de, p]));
  const titular = (f: Fila, recibio?: Paso): Titular => {
    const r = real(f.id), paso = dejo.get(f.id), vencio = limite !== null && ahora >= limite && falta(r) && !(recibio && recibio.en.getTime() >= limite);
    return { f, real: r, estado: paso ? "pas" : vencio && sabe ? "ven" : r, ...(recibio ? { recibio } : {}), ...(paso ? { paso } : vencio && !sabe ? { duda: true as const } : {}) };
  };
  const titulares = [...c.sel.map((f) => titular(f)), ...m.pasos.flatMap((p) => { const f = espera.get(p.a); return f ? [titular(f, p)] : []; })];
  const activos = titulares.filter((t) => t.estado !== "pas"), recibieron = new Set(m.pasos.map((p) => p.a)), enEspera = c.esp.filter((f) => !recibieron.has(f.id));
  const cuenta: Record<Estado, number> = { fir: 0, env: 0, una: 0, por: 0, rec: 0, ven: 0, pas: 0 };
  for (const t of titulares) cuenta[t.estado]++;
  return { titulares, activos, q: activos.length, espera: enEspera, disponibles: enEspera.filter((f) => !m.no[f.id]), cuenta, porPasar: cuenta.rec + cuenta.ven, completa: activos.length > 0 && cuenta.fir === activos.length };
}

export type Siguiente = { f: Fila; /** Personas con más puntaje que se saltó, y por cuál mínimo. */ salta: number; meta?: Meta; /** Nadie de la lista cumple ya todos los mínimos. */ imposible: boolean };
/** Quién recibiría el cupo de una persona: el puntaje más alto que mantiene los mínimos del grupo. */
export function siguiente(c: Confirmada, s: Situacion, id: string): Siguiente | null {
  const quedan = s.activos.filter((t) => t.f.id !== id), van = (l: readonly Fila[], k: Meta) => l.filter((f) => f[k]).length;
  // Un mínimo que ya no se alcanzaba al confirmar se decidió entonces: no se vuelve a pedir.
  const faltan = METAS.filter((k) => van(c.sel, k) >= c.cupos[k] && van(quedan.map((t) => t.f), k) < c.cupos[k]), [primera] = s.disponibles;
  if (!primera) return null;
  const i = s.disponibles.findIndex((f) => faltan.every((k) => f[k]));
  if (i < 0) return { f: primera, salta: 0, imposible: true };
  const meta = i ? faltan.find((k) => !primera[k]) : undefined;
  return { f: s.disponibles[i]!, salta: i, imposible: false, ...(meta ? { meta } : {}) };
}
