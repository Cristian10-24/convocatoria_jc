// Corregir los datos de una inscripción desde el panel (solo Administración: lo exige la ruta). Se valida con las mismas
// reglas del formulario con el que se respondió, pero solo lo que cambia: una inscripción vieja con otro dato que hoy no
// pasaría se puede corregir igual. El valor anterior queda en `cambios`, con quién y cuándo.
import "server-only";
import { MongoServerError, ObjectId, type Filter, type UpdateFilter } from "mongodb";
import { z } from "zod";
import { entorno } from "@/shared/config/env";
import { normalizarCorreo } from "@/shared/validation/correo";
import { hoyIso } from "@/shared/validation/fechas";
import { validarCelular } from "@/shared/validation/telefono";
import { limpiarEspacios, nombrePropio } from "@/shared/validation/textos";
import { ALERTAS } from "../config/alertas";
import { EDITABLES, EDITABLES_ACUDIENTE, EDITABLES_PERSONA, type CampoEditable, type DatosEditables } from "../config/editables";
import { ZONAS } from "../config/panel";
import type { DefinicionPais } from "../config/tipos";
import { leerFormularios } from "../formulario/leer";
import { coleccion, type Inscripcion } from "../repository";
import { claveDocumento, documentoNormalizado, Entrada, revisar } from "../schema";

type Actor = { id: string; nombre: string };
export const CuerpoEdicion = z.object({
  /** La que la persona tenía a la vista. */
  edicion: z.number().int().min(0),
  datos: z.partialRecord(z.enum(EDITABLES), z.string().max(200)),
}).strict();
export type CuerpoEdicion = z.infer<typeof CuerpoEdicion>;

/** Los datos editables como están guardados. */
export function editablesDe(d: Inscripcion): DatosEditables {
  const a = d.acudiente;
  return {
    ...Object.fromEntries(EDITABLES_PERSONA.map((c) => [c, d[c] ?? ""])),
    ...(a ? { acudienteNombres: a.nombres, acudienteApellidos: a.apellidos, acudienteRelacion: a.relacion, acudienteRelacionOtra: a.relacionOtra ?? "", acudienteTelefono: a.telefono, acudienteCorreo: a.correo } : {}),
  };
}

function normalizado(campo: CampoEditable, valor: string, d: Inscripcion, def: DefinicionPais): string {
  if (campo === "nombres" || campo === "apellidos" || campo === "acudienteNombres" || campo === "acudienteApellidos") return nombrePropio(valor);
  if (campo === "correo" || campo === "acudienteCorreo") return normalizarCorreo(valor);
  if (campo === "whatsapp" || campo === "telefonoAlterno" || campo === "acudienteTelefono") {
    const r = validarCelular(valor, def.config.telefono);
    return r.ok ? r.e164 : valor.trim();
  }
  if (campo === "documento") {
    const tipo = def.config.tiposDocumento.find((t) => t.id === d.tipoDocumento);
    return tipo ? documentoNormalizado(tipo.regla, valor) : valor.trim();
  }
  return limpiarEspacios(valor);
}

/** Dónde se guarda cada dato del acudiente. */
const RUTA: Partial<Record<CampoEditable, string>> = {
  acudienteNombres: "acudiente.nombres", acudienteApellidos: "acudiente.apellidos", acudienteRelacion: "acudiente.relacion",
  acudienteRelacionOtra: "acudiente.relacionOtra", acudienteTelefono: "acudiente.telefono", acudienteCorreo: "acudiente.correo",
};

type Guardado = { ok: true } | { ok: false; error: "conflicto" } | { ok: false; error: "repetido"; campo: "documento" | "correo" };
/** Guarda valores ya validados y normalizados, si nadie cambió la inscripción desde que se leyó. */
async function guardar(d: Inscripcion, cambian: [CampoEditable, string][], def: DefinicionPais, actor: Actor, en: Date): Promise<Guardado> {
  const col = await coleccion(), antes = editablesDe(d);
  const poner: Record<string, unknown> = {}, quitar: Record<string, ""> = {};
  for (const [campo, valor] of cambian) {
    if (campo === "acudienteRelacionOtra" && !valor) quitar[RUTA[campo]!] = "";
    else poner[RUTA[campo] ?? campo] = valor;
    if (campo === "documento") poner.claveDocumento = claveDocumento(def.config.tiposDocumento, d.tipoDocumento, valor);
    if (campo === "correo") {
      // El país exigía un correo por inscripción: la reserva pasa a la dirección nueva.
      if (d.correoReservado) poner.correoReservado = valor;
      const comparte = (await col.countDocuments({ convocatoria: d.convocatoria, correo: valor, _id: { $ne: d._id } }, { limit: 1 })) > 0;
      const otras = (d.alertas ?? []).filter((a) => a.codigo !== "correo_repetido");
      poner.alertas = comparte ? [...otras, { codigo: "correo_repetido", motivo: ALERTAS.correo_repetido }] : otras;
    }
  }
  const filtro: Filter<Inscripcion> = { _id: d._id, convocatoria: d.convocatoria, edicion: d.edicion ?? { $exists: false } };
  const cambio: UpdateFilter<Inscripcion> = {
    $set: poner, $inc: { edicion: 1 }, ...(Object.keys(quitar).length ? { $unset: quitar } : {}),
    $push: { cambios: { $each: cambian.map(([campo]) => ({ campo, antes: antes[campo] ?? "", por: actor.nombre, usuarioId: actor.id, en })) } },
  };
  try {
    return (await col.updateOne(filtro, cambio)).matchedCount === 1 ? { ok: true } : { ok: false, error: "conflicto" };
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return { ok: false, error: "repetido", campo: "correoReservado" in ((e.keyPattern as object | undefined) ?? {}) ? "correo" : "documento" };
    throw e;
  }
}

export type ResultadoEdicion = { ok: true; campos: CampoEditable[] } | { ok: false; error: "datos_invalidos"; errores: DatosEditables } | { ok: false; error: "conflicto" };
/** `d` ya pasó por el alcance de quien edita. Los campos que no llegan, o llegan iguales, no se tocan. */
export async function editarInscripcion(d: Inscripcion, cuerpo: CuerpoEdicion, actor: Actor, en = new Date()): Promise<ResultadoEdicion> {
  if ((d.edicion ?? 0) !== cuerpo.edicion) return { ok: false, error: "conflicto" };
  const def = (await leerFormularios()).de(d), antes = editablesDe(d), nuevos: DatosEditables = {};
  for (const [campo, valor] of Object.entries(cuerpo.datos) as [CampoEditable, string][]) {
    // Sin acudiente no hay datos de acudiente que corregir.
    if (d.acudiente || !(EDITABLES_ACUDIENTE as readonly string[]).includes(campo)) nuevos[campo] = normalizado(campo, valor, d, def);
  }
  const quedan = { ...antes, ...nuevos };
  if (quedan.acudienteRelacion !== undefined && quedan.acudienteRelacion !== "otro" && antes.acudienteRelacionOtra) nuevos.acudienteRelacionOtra = quedan.acudienteRelacionOtra = "";
  const cambian = (Object.entries(nuevos) as [CampoEditable, string][]).filter(([c, v]) => v !== (antes[c] ?? ""));
  if (!cambian.length) return { ok: true, campos: [] };

  // Con la edad que tenía al inscribirse: de eso depende si lleva acudiente.
  const forma = Entrada.safeParse({ ...quedan, tipoDocumento: d.tipoDocumento, fechaNacimiento: d.fechaNacimiento });
  if (!forma.success) return { ok: false, error: "datos_invalidos", errores: Object.fromEntries(forma.error.issues.map((i) => [String(i.path[0]), "Es demasiado largo."])) };
  // Los mensajes los lee el equipo: de «tú» en todos los países.
  const revisados = revisar({ ...def, config: { ...def.config, trato: "tu" } }, forma.data, hoyIso(ZONAS[d.pais].iana, d.creadoEn)).errores;
  const mirar = new Set<string>(cambian.map(([c]) => c));
  if (mirar.has("whatsapp")) mirar.add("telefonoAlterno");
  if (mirar.has("acudienteRelacion")) mirar.add("acudienteRelacionOtra");
  const errores = Object.fromEntries(Object.entries(revisados).filter(([c]) => mirar.has(c)).map(([c, e]) => [c, quedan[c as CampoEditable] ? e : "Este dato es obligatorio."]));
  if (Object.keys(errores).length) return { ok: false, error: "datos_invalidos", errores };

  const r = await guardar(d, cambian, def, actor, en);
  if (r.ok) return { ok: true, campos: cambian.map(([c]) => c) };
  if (r.error === "conflicto") return { ok: false, error: "conflicto" };
  return { ok: false, error: "datos_invalidos", errores: { [r.campo]: r.campo === "documento" ? "Otra inscripción de este país ya tiene este documento." : "Otra inscripción ya usa este correo, y su país pide uno por persona." } };
}

/** Corrige solo la dirección, desde el envío de accesos. false: no existe, alguien la cambió a la vez o no se puede repetir. `correo` ya viene validado. */
export async function corregirCorreo(id: string, correo: string, actor: Actor): Promise<boolean> {
  const d = await (await coleccion()).findOne({ _id: new ObjectId(id), convocatoria: entorno().CONVOCATORIA_ID });
  if (!d) return false;
  if (d.correo === correo) return true;
  return (await guardar(d, [["correo", correo]], (await leerFormularios()).de(d), actor, new Date())).ok;
}
