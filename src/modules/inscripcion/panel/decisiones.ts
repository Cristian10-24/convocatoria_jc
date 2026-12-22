// Decisiones sobre los posibles duplicados. Cada una es un documento nuevo que no se modifica: así queda quién decidió,
// cuándo y qué, también si después se cambia. Para cada inscripción vale la última decisión que la incluye.
import "server-only";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { entorno } from "@/shared/config/env";
import { conIndices } from "@/shared/db/mongo";
import { coleccion as inscripciones } from "../repository";

export const COL_DUPLICADOS = "insc_duplicados";

/** Inscripciones de una misma persona, y cuál se conserva. Las demás quedan «Repetidas». */
export type Persona = { ids: string[]; conserva: string };
export type Decision = {
  _id: ObjectId;
  convocatoria: string;
  /** La inscripción más antigua del grupo. Con `version` (índice único) impide que dos personas decidan a la vez. */
  ancla: string;
  version: number;
  /** Todas las inscripciones del grupo cuando se decidió. */
  ids: string[];
  tipo: "misma" | "distintas" | "reabierta";
  personas: Persona[];
  nota?: string;
  por: string;
  usuarioId: string;
  creadoEn: Date;
};

const db = conIndices("inscripcion_duplicados", (d: Db) => {
  const c = d.collection<Decision>(COL_DUPLICADOS);
  return Promise.all([
    c.createIndex({ convocatoria: 1, ancla: 1, version: 1 }, { unique: true, name: "una_decision_a_la_vez" }),
    c.createIndex({ convocatoria: 1, ids: 1 }),
  ]);
});
const coleccion = async () => (await db()).collection<Decision>(COL_DUPLICADOS);

/** De la más antigua a la más reciente. Con `ids`, solo las que incluyen alguna de esas inscripciones. */
export async function leerDecisiones(ids?: string[]): Promise<Decision[]> {
  return (await coleccion()).find({ convocatoria: entorno().CONVOCATORIA_ID, ...(ids ? { ids: { $in: ids } } : {}) }).sort({ creadoEn: 1, _id: 1 }).toArray();
}

/** Guarda la decisión. false: otra persona decidió antes sobre el mismo grupo. */
export async function guardarDecision(d: Omit<Decision, "_id" | "convocatoria">): Promise<boolean> {
  try {
    await (await coleccion()).insertOne({ _id: new ObjectId(), convocatoria: entorno().CONVOCATORIA_ID, ...d });
    return true;
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return false;
    throw e;
  }
}

/** La decisión que vale para cada inscripción. Recibe las decisiones de la más antigua a la más reciente. */
export function ultimaPorInscripcion(decisiones: Decision[]): Map<string, Decision> {
  return new Map(decisiones.flatMap((d) => d.ids.map((id) => [id, d] as const)));
}

/** La persona a la que se asignó la inscripción. Si la que se conservaba ya no existe, esa parte deja de valer. */
export function personaDe(id: string, decision: Decision | undefined, existe: (id: string) => boolean): Persona | undefined {
  return decision?.personas.find((p) => p.ids.includes(id) && existe(p.conserva));
}

/**
 * De estas inscripciones, las que están marcadas como repetidas. Es lo que la selección debe dejar por fuera. Nunca marca
 * una inscripción si la que se conservaba se borró: la persona se quedaría sin ninguna.
 */
export async function repetidasEntre(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const ultimas = ultimaPorInscripcion(await leerDecisiones(ids));
  const candidatas = ids.flatMap((id) => {
    const p = personaDe(id, ultimas.get(id), () => true);
    return p && p.conserva !== id ? [{ id, conserva: p.conserva }] : [];
  });
  if (!candidatas.length) return new Set();
  const vivas = await (await inscripciones()).find({ _id: { $in: candidatas.map((c) => new ObjectId(c.conserva)) } }, { projection: { _id: 1 } }).toArray();
  const existen = new Set(vivas.map((v) => v._id.toHexString()));
  return new Set(candidatas.filter((c) => existen.has(c.conserva)).map((c) => c.id));
}
