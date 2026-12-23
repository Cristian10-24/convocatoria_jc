// «Ver mi inscripción»: quien ya está inscrita pide un enlace, que llega solo al correo registrado y vence en minutos.
// Tres pasos, cada uno con su firma:
//   1. permiso: prueba que se escribió el documento de una inscripción que existe (al enviar el formulario, o con la fecha
//      de nacimiento). Lleva solo lo que la persona ya escribió y no deja ver nada.
//   2. enlace: con el permiso, el servidor escribe al correo registrado. La pantalla nunca muestra ese correo.
//   3. vista: con el enlace se lee la inscripción, sin poder cambiarla y sin las respuestas sociodemográficas.
import "server-only";
import { ObjectId } from "mongodb";
import { etapaDe } from "@/shared/config/convocatoria";
import { entorno } from "@/shared/config/env";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import { ZONA_PAIS } from "@/shared/config/calendario";
import { urlSitio } from "@/shared/config/sitio";
import { notificador } from "@/shared/notificaciones/notificador";
import { firmarEnlace, verificarEnlace } from "@/shared/security/firma";
import { consumir } from "@/shared/security/rateLimit";
import { MINUTOS_CONSULTA, PAGINA_CONSULTA, type CuerpoYaInscrita, type VistaInscripcion } from "./api";
import { correoConsulta } from "./config/correoConsulta";
import { txt } from "./config/textos";
import { definicionEnVersion } from "./formulario/almacen";
import { aBorrador, preguntaDe, textoRespuesta } from "./mostrar";
import { cargarDefinicion } from "./paises/cargar";
import * as repo from "./repository";
import { claveDocumento, documentoNormalizado } from "./schema";

const PERMISO = "pedir-consulta";
const CONSULTA = "consulta";
const MINUTOS_PERMISO = 60;
const DIA_EN_MINUTOS = 24 * 60;
const HORA_MS = 3_600_000;
/** Enlaces por inscripción y hora: nadie puede llenarle el buzón a otra persona. */
export const MAX_ENLACES_HORA = 3;
/** Pasos que se muestran. Quedan fuera las respuestas sociodemográficas y las de selección. */
const PASOS_VISIBLES = ["ubicacion", "personales", "acudiente", "estudios"];

export const firmarPermiso = (pais: PaisSlug, d: repo.Documento, ahora = Date.now()): string =>
  firmarEnlace(JSON.stringify([entorno().CONVOCATORIA_ID, pais, d.tipoDocumento, d.documento, d.claveDocumento]), PERMISO, MINUTOS_PERMISO / DIA_EN_MINUTOS, ahora);

/** Permiso si esa persona ya está inscrita. Exige la fecha de nacimiento: con el documento de otra persona no basta. */
export async function permisoSiInscrita(c: CuerpoYaInscrita): Promise<string | undefined> {
  const def = await cargarDefinicion(c.pais);
  const tipo = def?.config.tiposDocumento.find((t) => t.id === c.tipoDocumento);
  if (!def || !tipo) return undefined;
  const documento = documentoNormalizado(tipo.regla, c.documento);
  const d = { tipoDocumento: tipo.id, documento, claveDocumento: claveDocumento(def.config.tiposDocumento, tipo.id, documento) };
  const ins = await repo.buscarPorDocumento(entorno().CONVOCATORIA_ID, c.pais, d);
  return ins && ins.fechaNacimiento === c.fechaNacimiento ? firmarPermiso(c.pais, d) : undefined;
}

/** Envía el enlace al correo registrado. */
export async function enviarEnlace(permiso: string, ahora = Date.now()): Promise<{ ok: true } | { ok: false; error: "enlace" | "limite" | "correo" }> {
  const crudo = verificarEnlace(permiso, PERMISO, ahora);
  if (!crudo) return { ok: false, error: "enlace" };
  const [convocatoria, pais, tipoDocumento, documento, clave] = JSON.parse(crudo) as [string, PaisSlug, string, string, string];
  const ins = await repo.buscarPorDocumento(convocatoria, pais, { tipoDocumento, documento, claveDocumento: clave });
  const def = ins && (await cargarDefinicion(pais));
  if (!ins || !def) return { ok: false, error: "enlace" };
  const n = notificador();
  if (!n.activo) return { ok: false, error: "correo" };
  const id = ins._id.toHexString();
  if (!(await consumir("consulta-enlace", id, MAX_ENLACES_HORA, HORA_MS, ahora)).permitido) return { ok: false, error: "limite" };
  // El token va después de «#»: esa parte de la dirección no llega a los registros del servidor.
  const enlace = `${urlSitio()}${PAGINA_CONSULTA}#${firmarEnlace(id, CONSULTA, MINUTOS_CONSULTA / DIA_EN_MINUTOS, ahora)}`;
  const envio = await n.enviar(correoConsulta({ para: ins.correo, nombre: ins.nombres, trato: def.config.trato, etapa: etapaDe(pais), paisSlug: pais, minutos: MINUTOS_CONSULTA, enlace }));
  if (envio.ok) return { ok: true };
  console.error("[consulta] No se pudo enviar el enlace:", envio.error);
  return { ok: false, error: "correo" };
}

/** Lo que muestra la página, o null si el enlace no vale. */
export async function verInscripcion(token: string, ahora = Date.now()): Promise<VistaInscripcion | null> {
  const id = verificarEnlace(token, CONSULTA, ahora);
  if (!id || !ObjectId.isValid(id)) return null;
  const doc = await (await repo.coleccion()).findOne({ _id: new ObjectId(id) });
  const original = doc && (await cargarDefinicion(doc.pais));
  if (!doc || !original) return null;
  const def = await definicionEnVersion(original, doc.formulario);
  const datos = aBorrador(doc);
  return {
    radicado: doc.radicado,
    nombre: doc.nombres,
    pais: NOMBRE_PAIS[doc.pais],
    fecha: new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: ZONA_PAIS[doc.pais] }).format(doc.creadoEn),
    secciones: def.pasos
      .filter((p) => PASOS_VISIBLES.includes(p.id))
      .map((p) => ({
        titulo: txt(p.corto, def.config.trato),
        filas: p.campos.filter((c) => c !== "ciudadOtra").map((c) => ({ etiqueta: preguntaDe(def, c).etiqueta, valor: textoRespuesta(def, c, datos) })).filter((f) => f.valor),
      }))
      .filter((s) => s.filas.length),
  };
}
