// Puntaje final, cupos y mínimos de una ciudad. Funciones puras: con los mismos datos siempre dan lo mismo.
// Orden: primero los cambios a mano, luego por puntaje, y al final se cambian los últimos cupos para cumplir los mínimos.
import type { PaisSlug } from "@/shared/config/paises";
import { METAS, vigentes, type Cupos, type Formula, type Meta } from "./config";

export type Candidato = {
  id: string; radicado: string; nombre: string; pais: PaisSlug; lugar: string; ciudad: string; fechaNacimiento: string;
  /** De 0 a 100. null: no la tiene. */
  nota: number | null; prueba: number | null;
  /** Promedio de los jurados, de 1 a 5. null: falta al menos una nota. */
  entrevista: number | null;
  /** Solo de las preguntas que se usan aquí. */
  valores: Record<string, string | string[] | undefined>;
};
export type Parte = { valor: number; respuesta?: string[] };
export type Por = "pun" | "min" | "mano";
export type Fila = {
  id: string; partes: Record<string, Parte>; entrevista: number; base: number; puntos: { id: string; nombre: string; puntos: number }[]; extra: number; total: number;
  /** Por qué tiene cupo. Vacío: está en la lista de espera. */
  por: Por | ""; meta?: Meta;
} & Record<Meta, boolean>;

export type Marca = { motivo: string; por: string; usuarioId: string; en: Date };
export type Mano = Marca & { da: "si" | "no" };
/** Quiénes empataban y quiénes recibieron los cupos. */
export type Desempate = Marca & { entre: string[]; elegidos: string[] };
/** `faltaba`: lo que no se alcanzaba al decidir. Si cambia, hay que decidir otra vez. */
export type DecisionMeta = Marca & { que: "pun" | "libre"; faltaba: string };
export type Decisiones = { manos: ReadonlyMap<string, Mano>; empates: readonly Desempate[]; meta?: DecisionMeta };

const redondear = (n: number, d = 1): number => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
const lista = (v: string | string[] | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : []);

export function puntuar(f: Formula, c: Candidato): Fila {
  const entrevista = redondear(c.entrevista ?? 0, 4), genero = lista(c.valores.genero)[0], grado = lista(c.valores.grado)[0];
  const partes: Record<string, Parte> = { nota: { valor: c.nota ?? 0 }, pru: { valor: c.prueba ?? 0 }, ent: { valor: entrevista * 20 } };
  for (const x of f.extras) { const r = lista(c.valores[x.pregunta]); partes[x.id] = { valor: Math.max(0, ...r.map((o) => x.valores[o] ?? 0)), respuesta: r }; }
  const base = redondear(([["nota", f.pesos.nota], ["pru", f.pesos.pru], ["ent", f.pesos.ent], ...f.extras.map((x) => [x.id, x.peso] as const)] as const).reduce((t, [id, peso]) => t + partes[id]!.valor * peso, 0) / 100);
  const puntos = vigentes(f).filter((p) => lista(c.valores[p.pregunta]).some((r) => p.respuestas.includes(r))).map((p) => ({ id: p.id, nombre: p.nombre, puntos: p.puntos! }));
  const extra = Math.min(f.reglas.maximo, redondear(puntos.reduce((t, p) => t + p.puntos, 0)));
  return { id: c.id, partes, entrevista, base, puntos, extra, total: redondear(base + extra), por: "", muj: genero === "femenino", nb: genero === "no_binario", col: Boolean(grado) && grado !== "egresado", bac: grado === "egresado" };
}

export type EstadoMeta = { meta: Meta; van: number; minimo: number; faltan: number; /** Queda alguien de ese grupo en la lista de espera. */ hay: boolean };
export type Calculo = {
  sel: Fila[]; esp: Fila[];
  /** Con entrevista, pero por debajo de la nota mínima: no entran ni a la lista de espera. */
  bajo: Fila[];
  /** Sin todas las notas de los jurados. */
  falta: string[];
  metas: EstadoMeta[];
  /** Un empate sin resolver en los últimos cupos. `cupos`: cuántos hay para repartir. */
  empate: { entre: string[]; cupos: number } | null;
  /** Cupos guardados por decisión, porque una meta no se alcanza. */
  libres: number;
  decidida: boolean;
};
export const firmaMetas = (metas: readonly EstadoMeta[]): string => metas.filter((m) => m.faltan).map((m) => `${m.meta}${m.faltan}`).join(" ");

export function calcular(f: Formula, cupos: Cupos | null, d: Decisiones, gente: readonly Candidato[]): Calculo {
  const falta = gente.filter((c) => c.entrevista === null).map((c) => c.id), filas = gente.filter((c) => c.entrevista !== null).map((c) => puntuar(f, c));
  const mano = (r: Fila) => d.manos.get(r.id)?.da;
  // Un cupo dado a mano vale aunque no llegue a la nota mínima: alguien ya lo decidió y dejó el motivo.
  const esBajo = (r: Fila) => r.entrevista < f.reglas.minimo && mano(r) !== "si", bajo = filas.filter(esBajo), prefiere = new Set(d.empates.flatMap((e) => e.elegidos));
  const [k1, k2] = f.reglas.empate === "ent" ? (["ent", "pru"] as const) : (["pru", "ent"] as const);
  const iguales = (a: Fila, b: Fila): number => b.total - a.total || b.partes[k1]!.valor - a.partes[k1]!.valor || b.partes[k2]!.valor - a.partes[k2]!.valor;
  const orden = (a: Fila, b: Fila): number => iguales(a, b) || Number(prefiere.has(b.id)) - Number(prefiere.has(a.id)) || (a.id < b.id ? -1 : 1);
  const todas = filas.filter((r) => !esBajo(r)).sort(orden);
  if (!cupos) return { sel: [], esp: todas, bajo, falta, metas: [], empate: null, libres: 0, decidida: false };

  const hab = todas.filter((r) => mano(r) !== "no");
  let sel: Fila[] = hab.filter((r) => mano(r) === "si").slice(0, cupos.q).map((r) => ({ ...r, por: "mano" }));
  for (const r of hab) if (mano(r) !== "si" && sel.length < cupos.q) sel.push({ ...r, por: "pun" });
  const van = (k: Meta) => sel.filter((r) => r[k]).length;
  // Dos vueltas: cumplir un mínimo puede abrirle paso a otro.
  for (let vuelta = 0; vuelta < 2; vuelta++) for (const meta of METAS) while (van(meta) < cupos[meta]) {
    const dentro = new Set(sel.map((r) => r.id)), peores = [...sel].filter((r) => r.por !== "mano" && !r[meta]).sort((a, b) => orden(b, a));
    let cambio: [entra: Fila, sale: Fila] | undefined;
    for (const entra of hab) {
      if (!entra[meta] || dentro.has(entra.id)) continue;
      // Quien sale no puede dejar sin cumplir otro mínimo.
      const sale = peores.find((r) => METAS.every((j) => !r[j] || van(j) > cupos[j] || entra[j]));
      if (sale) { cambio = [entra, sale]; break; }
    }
    if (!cambio) break;
    sel = [...sel.filter((r) => r.id !== cambio[1].id), { ...cambio[0], por: "min", meta }];
  }
  const estado = (): EstadoMeta[] => { const dentro = new Set(sel.map((r) => r.id)); return METAS.filter((m) => cupos[m]).map((meta) => ({ meta, van: van(meta), minimo: cupos[meta], faltan: Math.max(0, cupos[meta] - van(meta)), hay: hab.some((r) => r[meta] && !dentro.has(r.id)) })); };
  let metas = estado(), libres = 0;
  const firma = firmaMetas(metas), decidida = Boolean(firma) && d.meta?.faltaba === firma;
  sel.sort(orden);
  if (decidida && d.meta!.que === "libre") {
    const quita = [...sel].reverse().filter((r) => r.por === "pun" && metas.every((m) => !r[m.meta] || m.van > m.minimo)).slice(0, Math.max(...metas.map((m) => m.faltan)));
    // Cada uno se revisa contra los que ya salieron, para no romper otro mínimo.
    for (const r of quita) if (metas.every((m) => !r[m.meta] || van(m.meta) > m.minimo)) sel = sel.filter((x) => x !== r);
    libres = Math.min(cupos.q, hab.length) - sel.length;
    metas = estado().map((m, i) => ({ ...m, faltan: Math.max(metas[i]!.faltan, m.faltan) }));
  }
  const dentro = new Set(sel.map((r) => r.id)), esp = todas.filter((r) => !dentro.has(r.id));
  return { sel, esp, bajo, falta, metas, empate: libres ? null : buscarEmpate(sel, esp.filter((r) => mano(r) !== "no"), iguales, d.empates), libres, decidida };
}

/** Alguien con cupo y alguien sin él con todo igual: lo decide una persona. */
function buscarEmpate(sel: readonly Fila[], esp: readonly Fila[], iguales: (a: Fila, b: Fila) => number, resueltos: readonly Desempate[]): Calculo["empate"] {
  for (const s of [...sel].reverse()) {
    if (s.por === "mano") continue;
    const sirve = (r: Fila) => !iguales(r, s) && (s.por !== "min" || r[s.meta!]), afuera = esp.filter(sirve);
    if (!afuera.length) continue;
    const adentro = sel.filter((r) => r.por !== "mano" && sirve(r)), entre = [...adentro, ...afuera].map((r) => r.id).sort();
    if (resueltos.some((d) => d.entre.join() === entre.join())) continue;
    return { entre, cupos: adentro.length };
  }
  return null;
}

export type Aviso = "cupos" | "falta" | "empate" | "meta";
/** Lo que impide confirmar la ciudad. */
export const avisosDe = (c: Calculo, cupos: Cupos | null): Aviso[] => [...(cupos ? [] : ["cupos" as const]), ...(c.falta.length ? ["falta" as const] : []), ...(c.empate ? ["empate" as const] : []), ...(c.metas.some((m) => m.faltan) && !c.decidida ? ["meta" as const] : [])];
