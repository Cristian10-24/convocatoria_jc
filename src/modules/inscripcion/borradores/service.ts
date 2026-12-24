// Borradores de inscripción y recordatorios. Reglas:
// - Solo datos de contacto (nombres, apellidos, correo, WhatsApp), país, sede, UTM, último paso y última actividad.
// - Conocer el id de un borrador no alcanza para ver sus datos: retomar exige un enlace firmado que vence en 7 días.
// - Máximo 2 recordatorios por persona, nunca a quien ya completó ni a quien pidió no recibirlos.
import "server-only";
import { ObjectId, type Filter } from "mongodb";
import { etapaDe, plazoConvocatoria, type Configuracion } from "@/shared/config/convocatoria";
import { configVigente } from "@/shared/convocatoria/almacen";
import { entorno } from "@/shared/config/env";
import { esPais, NOMBRE_PAIS, SEGMENTO_URL, TELEFONO_DE_PAIS, type PaisSlug } from "@/shared/config/paises";
import { urlSitio } from "@/shared/config/sitio";
import { notificador, type Correo } from "@/shared/notificaciones/notificador";
import { firmarEnlace, verificarEnlace } from "@/shared/security/firma";
import { correoValido, normalizarCorreo } from "@/shared/validation/correo";
import { validarCelular } from "@/shared/validation/telefono";
import { limpiarEspacios, nombrePropio } from "@/shared/validation/textos";
import { correoRecordatorio, mensajeWhatsapp } from "../config/correoRecordatorio";
import { DEFINICIONES } from "../config/paises";
import { txt } from "../config/textos";
import { cargarDefinicion } from "../paises/cargar";
import { firmarPase } from "../plazo";
import { ZONA_VARIOS_PAISES, ZONAS } from "../config/panel";
import type { AlcancePanel } from "../panel/filtros";
import { DIAS_ENLACE_RETOMAR, DIAS_TRAS_CIERRE, HORAS_SIN_ACTIVIDAD, MAX_RECORDATORIOS, type CuerpoBorrador, type DatosRetomar } from "./contrato";
import * as repo from "./repository";

const anio = () => /(\d{4})/.exec(entorno().CONVOCATORIA_ID)?.[1] ?? "";

/** Fecha de borrado: 60 días después del cierre del país; sin fecha de cierre, 180 días desde hoy. */
export function expiracionBorrador(pais: PaisSlug, config: Configuracion, ahora = new Date()): Date {
  const { cierraEn } = plazoConvocatoria(pais, { entorno: config, ahora: ahora.getTime() });
  const base = cierraEn ?? ahora.getTime() + 120 * 86_400_000;
  return new Date(base + DIAS_TRAS_CIERRE * 86_400_000);
}

export type ResultadoBorrador = { ok: true } | { ok: false; error: "datos_invalidos" };

/** Guarda o actualiza el borrador (desde el paso de Datos personales en adelante). */
export async function guardarBorrador(c: CuerpoBorrador, ahora = new Date()): Promise<ResultadoBorrador> {
  const correo = normalizarCorreo(c.correo);
  if (!correoValido(correo)) return { ok: false, error: "datos_invalidos" };
  const whatsapp = c.whatsapp ? validarCelular(c.whatsapp, TELEFONO_DE_PAIS[c.pais]) : null;
  // Solo la definición de ese país (si está rota, ese borrador va sin sede y los demás países no se enteran).
  const def = await cargarDefinicion(c.pais).catch(() => null);
  const sede = c.sede && def?.config.sedes.some((s) => s.id === c.sede) ? c.sede : undefined;
  const o = c.origen ?? {};
  const utm = Object.fromEntries(([["source", o.utm_source], ["medium", o.utm_medium], ["campaign", o.utm_campaign], ["content", o.utm_content], ["term", o.utm_term], ["id", o.utm_id]] as const).filter(([, v]) => v));
  await repo.guardar(
    { convocatoria: entorno().CONVOCATORIA_ID, pais: c.pais, correo },
    {
      ultimoPaso: c.paso,
      nombres: c.nombres ? nombrePropio(limpiarEspacios(c.nombres)) : undefined,
      apellidos: c.apellidos ? nombrePropio(limpiarEspacios(c.apellidos)) : undefined,
      whatsapp: whatsapp?.ok ? whatsapp.e164 : undefined,
      sede,
      utm,
      idLocal: c.local,
    },
    { ahora, expiraEn: expiracionBorrador(c.pais, await configVigente(), ahora) },
  );
  return { ok: true };
}

export { completarBorrador } from "./completar";

// ---------- Enlaces firmados ----------

export const enlaceRetomar = (b: Pick<repo.Borrador, "_id" | "pais">, ahora = Date.now()) =>
  `${urlSitio()}/inscripcion/${SEGMENTO_URL[b.pais]}?retomar=${encodeURIComponent(firmarEnlace(b._id.toHexString(), "retomar", DIAS_ENLACE_RETOMAR, ahora))}&utm_source=recordatorio&utm_medium=email&utm_campaign=recordatorio`;
export const enlaceBaja = (b: Pick<repo.Borrador, "_id">, ahora = Date.now()) =>
  `${urlSitio()}/recordatorios/baja?t=${encodeURIComponent(firmarEnlace(b._id.toHexString(), "baja", 365, ahora))}`;

/** Datos de contacto para precargar, si el enlace es válido y el borrador sigue incompleto. */
export async function datosParaRetomar(token: string, pais: PaisSlug, ahora = Date.now()): Promise<DatosRetomar | null> {
  const id = verificarEnlace(token, "retomar", ahora);
  if (!id) return null;
  const b = await repo.porId(id);
  if (!b || b.pais !== pais || b.estado !== "incompleto") return null;
  // El WhatsApp se devuelve en el formato nacional que escribe la persona.
  const tel = b.whatsapp ? validarCelular(b.whatsapp, TELEFONO_DE_PAIS[pais]) : null;
  return { nombres: b.nombres ?? "", apellidos: b.apellidos ?? "", correo: b.correo, whatsapp: tel?.ok ? tel.nacional : undefined, sede: b.sede, ultimoPaso: b.ultimoPaso, local: b.idLocal, pase: firmarPase(pais, b.creadoEn.getTime(), ahora) };
}

/** «No quiero recibir más recordatorios». true si el enlace es válido. */
export async function darDeBaja(token: string): Promise<boolean> {
  const id = verificarEnlace(token, "baja");
  return id ? repo.noRecordar(id) : false;
}

// ---------- Panel ----------

export type FiltrosIncompletas = { pais?: PaisSlug; sede?: string; campana?: string; desde?: string; hasta?: string; pendientes?: boolean };

export function filtroIncompletas(alcance: AlcancePanel, f: FiltrosIncompletas, ahora = new Date()): Filter<repo.Borrador> {
  const permitidos = alcance.paises.filter(esPais);
  const paises = f.pais ? (permitidos.includes(f.pais) ? [f.pais] : []) : [...permitidos];
  const zona = paises.length === 1 ? ZONAS[paises[0]!] : ZONA_VARIOS_PAISES;
  const filtro: Filter<repo.Borrador> = { convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: paises }, estado: "incompleto" };
  if (f.sede) filtro.sede = f.sede;
  if (f.campana) filtro["utm.campaign"] = f.campana;
  if (f.desde || f.hasta) {
    filtro.ultimaActividad = {
      ...(f.desde ? { $gte: new Date(`${f.desde}T00:00:00${zona.desfase}`) } : {}),
      ...(f.hasta ? { $lte: new Date(`${f.hasta}T23:59:59.999${zona.desfase}`) } : {}),
    };
  }
  if (f.pendientes) {
    filtro.noRecordar = { $ne: true };
    filtro.recordatoriosEnviados = { $lt: MAX_RECORDATORIOS };
    filtro.ultimaActividad = { ...((filtro.ultimaActividad as object) ?? {}), $lte: new Date(ahora.getTime() - HORAS_SIN_ACTIVIDAD * 3_600_000) };
  }
  return filtro;
}

export type FilaIncompleta = {
  id: string; pais: PaisSlug; nombre: string; correo: string; whatsapp?: string; sede?: string; ultimoPaso: string; ultimoPasoNombre: string;
  ultimaActividad: Date; campana?: string; recordatorios: number; noRecordar: boolean; pendiente: boolean; mensajeWhatsapp: string;
};

const nombrePaso = (pais: PaisSlug, paso: string) => {
  const p = DEFINICIONES[pais].pasos.find((x) => x.id === paso);
  if (p) return txt(p.corto, DEFINICIONES[pais].config.trato);
  return paso === "resumen" ? "Resumen" : paso === "autorizacion" ? "Autorización de datos" : paso;
};

export async function listarIncompletas(alcance: AlcancePanel, f: FiltrosIncompletas, limite = 1000, ahora = new Date()): Promise<FilaIncompleta[]> {
  const docs = await (await repo.coleccionBorradores()).find(filtroIncompletas(alcance, f, ahora)).sort({ ultimaActividad: -1 }).limit(limite).toArray();
  const corte = ahora.getTime() - HORAS_SIN_ACTIVIDAD * 3_600_000;
  return docs.map((b) => {
    const nombre = [b.nombres, b.apellidos].filter(Boolean).join(" ") || b.correo;
    return {
      id: b._id.toHexString(), pais: b.pais, nombre, correo: b.correo, whatsapp: b.whatsapp, sede: b.sede, ultimoPaso: b.ultimoPaso,
      ultimoPasoNombre: nombrePaso(b.pais, b.ultimoPaso), ultimaActividad: b.ultimaActividad, campana: b.utm?.campaign,
      recordatorios: b.recordatoriosEnviados, noRecordar: !!b.noRecordar,
      pendiente: !b.noRecordar && b.recordatoriosEnviados < MAX_RECORDATORIOS && b.ultimaActividad.getTime() <= corte,
      mensajeWhatsapp: mensajeWhatsapp({ nombre: b.nombres ?? "", trato: DEFINICIONES[b.pais].config.trato, etapa: etapaDe(b.pais), enlace: enlaceRetomar(b, ahora.getTime()) }),
    };
  });
}

/** Indicadores: incompletas, pendientes de recordatorio y cuántas completaron después de un recordatorio. */
export async function resumenIncompletas(alcance: AlcancePanel, ahora = new Date()) {
  const permitidos = alcance.paises.filter(esPais);
  const base = { convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: permitidos } };
  const col = await repo.coleccionBorradores();
  const [incompletas, pendientes, conRecordatorio, recuperadas] = await Promise.all([
    col.countDocuments({ ...base, estado: "incompleto" }),
    col.countDocuments(filtroIncompletas(alcance, { pendientes: true }, ahora)),
    col.countDocuments({ ...base, recordatoriosEnviados: { $gt: 0 } }),
    col.countDocuments({ ...base, estado: "completado", $expr: { $gt: ["$completadoEn", "$primerRecordatorioEn"] }, primerRecordatorioEn: { $exists: true } }),
  ]);
  return { incompletas, pendientes, conRecordatorio, recuperadas };
}

export type ResultadoRecordatorios = { enviados: number; omitidos: number; fallidos: number; desactivado: boolean };

type ArmarRecordatorio = (b: repo.Borrador, enlaces: { retomar: string; baja: string }) => Correo;
const conSuTexto: ArmarRecordatorio = (b, enlaces) => correoRecordatorio({
  para: b.correo, nombre: b.nombres ?? "", trato: DEFINICIONES[b.pais].config.trato, etapa: etapaDe(b.pais), paisSlug: b.pais, pais: NOMBRE_PAIS[b.pais], anio: anio(), enlaceRetomar: enlaces.retomar, enlaceBaja: enlaces.baja,
});
/** Envía un recordatorio. null: no corresponde (ya terminó, pidió no recibirlos, llegó al máximo) o lo tiene otro proceso. */
export async function recordar(id: ObjectId, filtro: Filter<repo.Borrador>, actor: string, ahora = new Date(), armar = conSuTexto, enviar = (c: Correo) => notificador().enviar(c), lote?: string): Promise<boolean | null> {
  const b = await repo.tomarParaRecordatorio(id, filtro, MAX_RECORDATORIOS, ahora, lote);
  if (!b) return null;
  const envio = await enviar(armar(b, { retomar: enlaceRetomar(b, ahora.getTime()), baja: enlaceBaja(b, ahora.getTime()) }));
  await repo.registrarRecordatorio(b._id, envio.ok
    ? { enviadoEn: ahora, estado: "enviado", messageId: envio.messageId, por: actor }
    : { enviadoEn: ahora, estado: "fallido", error: envio.error.slice(0, 200), por: actor });
  return envio.ok;
}

/** Envía recordatorios a los borradores elegidos (solo los que corresponden y están en el alcance). */
export async function enviarRecordatorios(ids: string[], alcance: AlcancePanel, actor: string, ahora = new Date()): Promise<ResultadoRecordatorios> {
  if (!notificador().activo) return { enviados: 0, omitidos: ids.length, fallidos: 0, desactivado: true };
  const alcanceFiltro: Filter<repo.Borrador> = { convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: alcance.paises.filter(esPais) } };
  const r: ResultadoRecordatorios = { enviados: 0, omitidos: 0, fallidos: 0, desactivado: false };
  for (const id of [...new Set(ids)].slice(0, 200)) {
    const ok = ObjectId.isValid(id) && id.length === 24 ? await recordar(new ObjectId(id), alcanceFiltro, actor, ahora) : null;
    r[ok === null ? "omitidos" : ok ? "enviados" : "fallidos"]++;
  }
  return r;
}

/** Inscripciones sin terminar de estos países, para el recordatorio de Correos. */
export async function borradoresIncompletos(paises: readonly PaisSlug[]): Promise<repo.Borrador[]> {
  return (await repo.coleccionBorradores()).find({ convocatoria: entorno().CONVOCATORIA_ID, pais: { $in: [...paises] }, estado: "incompleto" }).sort({ _id: 1 }).toArray();
}
