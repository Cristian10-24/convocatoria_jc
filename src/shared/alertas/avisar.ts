// Aviso por correo al equipo técnico cuando algo falla. Reglas:
// - Nunca lanza ni demora a quien la llama: se usa dentro de enSegundoPlano().
// - La misma alerta no se repite antes de `cadaMin`: una caída con mil envíos manda un correo, no mil. El control vive
//   en MongoDB (todas las instancias) y en memoria, por si lo que se cayó es la base.
// - Sin ALERTAS_CORREO o sin Amazon SES solo queda el registro.
// No detecta que la app completa está caída: para eso un servicio externo revisa /api/salud (docs/operacion/alertas.md).
import "server-only";
import { entorno } from "@/shared/config/env";
import { urlSitio } from "@/shared/config/sitio";
import { getDb } from "@/shared/db/mongo";
import { escapar } from "@/shared/notificaciones/marco";
import { notificador } from "@/shared/notificaciones/notificador";
import { ALERTAS, type CodigoAlerta } from "./config";

export const COL_ALERTAS = "alertas_enviadas";
type Enviada = { _id: CodigoAlerta; hasta: Date; ultimaEn: Date };

const enMemoria = new Map<CodigoAlerta, number>();
/** Solo para pruebas. */
export const olvidarAlertas = () => enMemoria.clear();

/** Si la base no responde en este tiempo, se avisa sin ella. */
const ESPERA_BASE_MS = 3_000;

/** Reserva el turno de esta alerta. false = ya se avisó hace poco. */
async function tomarTurno(codigo: CodigoAlerta, ahora: number): Promise<boolean> {
  const hasta = ahora + ALERTAS[codigo].cadaMin * 60_000;
  if ((enMemoria.get(codigo) ?? 0) > ahora) return false;
  enMemoria.set(codigo, hasta);
  const enBase = async () => {
    const col = (await getDb()).collection<Enviada>(COL_ALERTAS);
    try {
      await col.updateOne({ _id: codigo, hasta: { $lte: new Date(ahora) } }, { $set: { hasta: new Date(hasta), ultimaEn: new Date(ahora) } }, { upsert: true });
      return true;
    } catch (e) {
      // Ya existe y sigue vigente: el upsert choca con el _id.
      if ((e as { code?: number }).code === 11000) return false;
      throw e;
    }
  };
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<boolean>((r) => { reloj = setTimeout(() => r(true), ESPERA_BASE_MS); });
  return Promise.race([enBase().catch(() => true), limite]).finally(() => clearTimeout(reloj));
}

export const destinatariosAlertas = (): string[] =>
  (entorno().ALERTAS_CORREO ?? "").split(",").map((c) => c.trim()).filter((c) => /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(c)).slice(0, 5);

/** @param detalle  dato técnico corto (nombre del error, país…). Nunca datos de personas. */
export async function avisar(codigo: CodigoAlerta, detalle = "", ahora = Date.now()): Promise<"enviada" | "repetida" | "sin_destino" | "fallida"> {
  try {
    const { asunto, revisar, cadaMin } = ALERTAS[codigo];
    console.error(`[alerta] ${codigo}${detalle ? `: ${detalle}` : ""}`);
    const para = destinatariosAlertas();
    const n = notificador();
    if (!para.length || !n.activo) return "sin_destino";
    if (!(await tomarTurno(codigo, ahora))) return "repetida";
    const hora = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" }).format(ahora);
    const lineas = [
      asunto + ".", revisar, ...(detalle ? [`Detalle técnico: ${detalle.slice(0, 200)}`] : []),
      `Sitio: ${urlSitio()}. Hora: ${hora} (Bogotá).`, `Si sigue fallando, este aviso se repite como máximo cada ${cadaMin} minutos.`,
    ];
    const envios = await Promise.all(para.map((p) => n.enviar({
      para: p, asunto: `[Alerta convocatoria] ${asunto}`, texto: lineas.join("\n\n"),
      html: lineas.map((l) => `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:22px">${escapar(l)}</p>`).join(""), etiqueta: "alerta",
    })));
    if (envios.some((e) => e.ok)) return "enviada";
    enMemoria.delete(codigo);
    return "fallida";
  } catch (e) {
    console.error("[alerta] No se pudo avisar:", e instanceof Error ? e.name : "error");
    return "fallida";
  }
}
