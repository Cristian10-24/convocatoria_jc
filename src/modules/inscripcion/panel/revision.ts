// Revisión de los posibles duplicados: qué ve cada persona del panel y cómo se guarda una decisión. No sabe de HTTP ni de
// permisos (los exige la ruta). Los grupos se arman con todos los países, y de una inscripción que está fuera del alcance de
// la persona salen de aquí solo el país, la fecha y qué coincide: nunca su nombre, sus datos, su número ni su id.
import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { PaisSlug } from "@/shared/config/paises";
import { TAM_PAGINA } from "../config/panel";
import { guardarDecision, leerDecisiones, personaDe, ultimaPorInscripcion, type Decision, type Persona } from "./decisiones";
import { posiblesDuplicados, type Candidata, type GrupoDuplicado } from "./duplicados";
import type { AlcancePanel } from "./filtros";
import { MOTIVOS, type FiltrosDuplicados, type Motivo } from "./filtrosDuplicados";
import { nombreTipoDocumento } from "./presentacion";

export type Marca = "conserva" | "repetida";
type Comun = { pais: PaisSlug; creadoEn: string; coincide: Motivo[]; marca?: Marca };
export type RegistroVisible = Comun & { reservada: false; id: string; nombre: string; radicado: string; tipoDocumento: string; documento: string; fechaNacimiento: string; correo: string; whatsapp: string };
/** `reservada`: es de un país que la persona no ve. */
export type RegistroVista = RegistroVisible | (Comun & { reservada: true });

export type DecisionVista = { tipo: "misma" | "distintas"; conserva: string[]; nota?: string; por: string; en: string };
export type FilaDuplicado = {
  /** Una inscripción del grupo que la persona sí ve: identifica al grupo en la dirección. */
  id: string;
  nombre: string;
  /** La otra persona del grupo, si son dos y la puede ver. */
  otra?: string;
  cantidad: number;
  paises: PaisSlug[];
  motivos: Motivo[];
  ultima: { en: string; pais: PaisSlug };
  decision?: DecisionVista;
};
export type GrupoVista = {
  id: string;
  /**
   * Cambia si entra otra inscripción o si alguien decide: evita guardar sobre algo que ya no es lo que se veía. Vacía si
   * la persona no ve todo el grupo: no puede decidir.
   */
  huella: string;
  motivos: { id: Motivo; cantidad: number }[];
  registros: RegistroVista[];
  decision?: DecisionVista;
  /** Ya se había decidido, pero después entró otra inscripción al grupo. */
  anterior?: DecisionVista;
  /** Las personas ya marcadas, para proponerlas al volver a decidir. */
  personas: Persona[];
  siguiente?: string;
};

type Revisado = { grupo: GrupoDuplicado; ids: string[]; huella: string; vigente?: Decision; anterior?: Decision; personas: Persona[] };

function revisar(grupo: GrupoDuplicado, ultimas: Map<string, Decision>): Revisado {
  const ids = grupo.inscripciones.map((i) => i.id);
  const existe = (id: string) => ids.includes(id);
  const propias = ids.map((id) => ultimas.get(id));
  const reciente = propias.reduce((a, b) => (!a || (b && b.creadoEn >= a.creadoEn) ? (b ?? a) : a), undefined);
  // Vale si una sola decisión cubre a todo el grupo y se conservan las inscripciones que eligió.
  const completa = reciente && propias.every((d) => d === reciente) && reciente.personas.every((p) => existe(p.conserva));
  const vigente = completa && reciente.tipo !== "reabierta" ? reciente : undefined;
  const personas = [...new Set(ids.map((id) => personaDe(id, ultimas.get(id), existe)).filter((p) => p !== undefined))];
  const huella = createHash("sha256").update([...ids].sort().join(",")).update(propias.map((d) => d?._id.toHexString() ?? "-").sort().join(",")).digest("hex").slice(0, 32);
  return { grupo, ids, huella, personas, ...(vigente ? { vigente } : reciente && reciente.tipo !== "reabierta" ? { anterior: reciente } : {}) };
}

async function todos(): Promise<Revisado[]> {
  const [grupos, decisiones] = await Promise.all([posiblesDuplicados(), leerDecisiones()]);
  const ultimas = ultimaPorInscripcion(decisiones);
  return grupos.map((g) => revisar(g, ultimas));
}

const nombreDe = (c: Candidata) => `${c.apellidos}, ${c.nombres}`;
const visibles = (r: Revisado, alcance: AlcancePanel) => r.grupo.inscripciones.filter((i) => alcance.paises.includes(i.pais));

function vistaDecision(d: Decision | undefined, r: Revisado, alcance: AlcancePanel): DecisionVista | undefined {
  if (!d || d.tipo === "reabierta") return undefined;
  const ver = visibles(r, alcance);
  const todas = ver.length === r.ids.length;
  return {
    tipo: d.tipo, por: d.por, en: d.creadoEn.toISOString(),
    conserva: d.personas.flatMap((p) => ver.find((i) => i.id === p.conserva)?.radicado ?? []),
    // La nota es texto libre: puede nombrar a la persona del otro país.
    ...(d.nota && todas ? { nota: d.nota } : {}),
  };
}

const simple = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
function contiene(c: Candidata, q: string): boolean {
  const junto = simple([c.nombres, c.apellidos, c.documento, c.correo, c.whatsapp, c.radicado].join(" "));
  const sinSignos = junto.replace(/[\s-]/g, "");
  return simple(q).split(/\s+/).every((p) => junto.includes(p)) || sinSignos.includes(simple(q).replace(/[\s-]/g, ""));
}

/** Los grupos que la persona puede ver con estos filtros: primero los que faltan por revisar y los motivos más fuertes. */
function filtrar(grupos: Revisado[], alcance: AlcancePanel, f: FiltrosDuplicados): Revisado[] {
  return grupos
    .filter((r) => {
      const ver = visibles(r, alcance);
      return ver.length > 0 && (!f.pais || ver.some((i) => i.pais === f.pais)) && (!f.motivo || r.grupo.motivos.includes(f.motivo))
        && (!f.revision || (f.revision === "revisado") === Boolean(r.vigente)) && (!f.q || ver.some((i) => contiene(i, f.q!)));
    })
    .sort((a, b) => Number(Boolean(a.vigente)) - Number(Boolean(b.vigente)));
}

export async function listarDuplicados(alcance: AlcancePanel, f: FiltrosDuplicados): Promise<{ filas: FilaDuplicado[]; total: number; porRevisar: number; hay: boolean; pagina: number; paginas: number }> {
  const propios = (await todos()).filter((r) => visibles(r, alcance).length);
  const res = filtrar(propios, alcance, f);
  const paginas = Math.max(1, Math.ceil(res.length / TAM_PAGINA));
  const pagina = Math.min(f.pagina, paginas);
  const filas = res.slice((pagina - 1) * TAM_PAGINA, pagina * TAM_PAGINA).map((r): FilaDuplicado => {
    const ver = visibles(r, alcance);
    const ultima = r.grupo.inscripciones.at(-1)!;
    const decision = vistaDecision(r.vigente, r, alcance);
    return {
      id: ver[0]!.id, nombre: nombreDe(ver[0]!), cantidad: r.ids.length, paises: [...new Set(ver.map((i) => i.pais))], motivos: r.grupo.motivos,
      ultima: { en: ultima.creadoEn.toISOString(), pais: ultima.pais },
      ...(r.ids.length === 2 && ver[1] ? { otra: nombreDe(ver[1]) } : {}), ...(decision ? { decision } : {}),
    };
  });
  return { filas, total: res.length, porRevisar: propios.filter((r) => !r.vigente).length, hay: propios.length > 0, pagina, paginas };
}

/** El grupo de una inscripción que la persona ve. null si no está en ninguno o si es de otro país. */
export async function verGrupo(alcance: AlcancePanel, id: string, f: FiltrosDuplicados): Promise<GrupoVista | null> {
  const grupos = await todos();
  const r = grupos.find((x) => visibles(x, alcance).some((i) => i.id === id));
  if (!r) return null;
  const lista = filtrar(grupos, alcance, f);
  const i = lista.indexOf(r);
  const siguiente = [...lista.slice(i + 1), ...lista.slice(0, Math.max(0, i))].find((x) => x !== r && !x.vigente);
  const registros = r.grupo.inscripciones.map((c): RegistroVista => {
    const persona = r.personas.find((p) => p.ids.includes(c.id));
    const comun: Comun = {
      pais: c.pais, creadoEn: c.creadoEn.toISOString(), coincide: MOTIVOS.filter((m) => r.grupo.coincide[m].has(c.id)),
      ...(persona ? { marca: persona.conserva === c.id ? "conserva" : "repetida" } : {}),
    };
    if (!alcance.paises.includes(c.pais)) return { ...comun, reservada: true };
    return {
      ...comun, reservada: false, id: c.id, nombre: nombreDe(c), radicado: c.radicado, tipoDocumento: nombreTipoDocumento(c.pais, c.tipoDocumento),
      documento: c.documento, fechaNacimiento: c.fechaNacimiento, correo: c.correo, whatsapp: c.whatsapp,
    };
  });
  const decision = vistaDecision(r.vigente, r, alcance);
  const anterior = vistaDecision(r.anterior, r, alcance);
  const completo = registros.every((x) => !x.reservada);
  return {
    id, huella: completo ? r.huella : "", motivos: r.grupo.motivos.map((m) => ({ id: m, cantidad: r.grupo.coincide[m].size })), registros,
    // Llevan ids: solo salen si la persona ve todo el grupo.
    personas: completo ? r.personas : [],
    ...(decision ? { decision } : {}), ...(anterior ? { anterior } : {}), ...(siguiente ? { siguiente: visibles(siguiente, alcance)[0]!.id } : {}),
  };
}

// ---------- Decidir ----------

const Huella = z.string().regex(/^[0-9a-f]{32}$/);
const Id = z.string().regex(/^[0-9a-f]{24}$/);
export const CuerpoDecision = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("misma"), huella: Huella, ids: z.array(Id).min(2).max(1000), conserva: Id, nota: z.string().trim().max(500).optional() }).strict(),
  z.object({ tipo: z.literal("distintas"), huella: Huella }).strict(),
  z.object({ tipo: z.literal("reabierta"), huella: Huella }).strict(),
]);
export type CuerpoDecision = z.infer<typeof CuerpoDecision>;
export type ResultadoDecision = { ok: true; detalle: string } | { ok: false; error: "no_encontrado" | "conflicto" | "datos_invalidos" };

/** `id`: cualquier inscripción del grupo. Solo decide quien ve todas las inscripciones del grupo. */
export async function decidirGrupo(alcance: AlcancePanel, id: string, cuerpo: CuerpoDecision, actor: { id: string; nombre: string }, ahora = new Date()): Promise<ResultadoDecision> {
  const [grupos, decisiones] = await Promise.all([posiblesDuplicados(), leerDecisiones()]);
  const grupo = grupos.find((g) => g.inscripciones.some((i) => i.id === id));
  if (!grupo || !grupo.inscripciones.every((i) => alcance.paises.includes(i.pais))) return { ok: false, error: "no_encontrado" };
  const r = revisar(grupo, ultimaPorInscripcion(decisiones));
  if (r.huella !== cuerpo.huella) return { ok: false, error: "conflicto" };

  let personas: Persona[] = [];
  let nota: string | undefined;
  if (cuerpo.tipo === "reabierta") {
    if (!r.vigente) return { ok: false, error: "conflicto" };
  } else if (cuerpo.tipo === "distintas") {
    if (r.vigente) return { ok: false, error: "conflicto" };
  } else {
    const ids = [...new Set(cuerpo.ids)];
    const otras = r.personas.filter((p) => !p.ids.some((x) => ids.includes(x)));
    // Sobre un grupo ya revisado solo se suma otra persona: para cambiar lo decidido, primero se vuelve a revisar.
    if (r.vigente && (r.vigente.tipo === "distintas" || otras.length !== r.personas.length)) return { ok: false, error: "conflicto" };
    if (ids.length < 2 || !ids.includes(cuerpo.conserva) || !ids.every((x) => r.ids.includes(x))) return { ok: false, error: "datos_invalidos" };
    personas = [...otras, { ids, conserva: cuerpo.conserva }];
    nota = [r.vigente?.nota, cuerpo.nota].filter(Boolean).join("\n") || undefined;
  }
  const ancla = r.ids[0]!;
  const version = Math.max(0, ...decisiones.filter((d) => d.ancla === ancla).map((d) => d.version)) + 1;
  const guardada = await guardarDecision({ ancla, version, ids: r.ids, tipo: cuerpo.tipo, personas, ...(nota ? { nota } : {}), por: actor.nombre, usuarioId: actor.id, creadoEn: ahora });
  if (!guardada) return { ok: false, error: "conflicto" };

  // Para la auditoría: números de inscripción, sin nombres ni documentos.
  const radicado = (x: string) => grupo.inscripciones.find((i) => i.id === x)?.radicado ?? "";
  const detalle = cuerpo.tipo === "misma" ? `misma persona: ${cuerpo.ids.map(radicado).join(", ")}; se conserva ${radicado(cuerpo.conserva)}`
    : `${cuerpo.tipo === "distintas" ? "personas distintas" : "se volvió a revisar"}: ${r.ids.map(radicado).join(", ")}`;
  return { ok: true, detalle };
}
