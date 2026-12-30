// Reglas de los envíos, sin base de datos: a quién le falta el correo, por qué no salió y cómo se nombra cada estado.
import type { Grupo } from "@/shared/correos/plantillas";
import type { Registro } from "./tipos";

/** Un recordatorio se puede repetir una vez, y no antes de tres días. */
export const MAX_RECORDATORIOS = 2;
export const DIAS_ENTRE_RECORDATORIOS = 3;
const ESPERA_MS = DIAS_ENTRE_RECORDATORIOS * 86_400_000;
/** Los demás correos se envían una sola vez por persona. */
/** `cadaMs`: los de contratos se repiten las veces que haga falta, con ese tiempo entre uno y otro. */
export function leFalta(r: Registro | undefined, grupo: Grupo, ahora: number, sobre?: string, cadaMs?: number): boolean {
  if (!r || r.estado !== "enviado") return r?.estado !== "fallido";
  if (sobre && r.sobre !== sobre) return true;
  if (cadaMs) return r.en <= ahora - cadaMs;
  return grupo === "rec" && r.envios < MAX_RECORDATORIOS && r.en <= ahora - ESPERA_MS;
}

export const MOTIVO = {
  direccion: "La dirección no es válida",
  limite: "El servicio de correo llegó a su límite",
  rechazo: "El servicio de correo no lo aceptó",
  firma: "ZapSign no entregó su enlace",
  servicio: "El servicio de correo no respondió",
} as const;
export type Motivo = keyof typeof MOTIVO;
/** El error que se guarda es técnico y sin datos personales: aquí se traduce. */
export function motivoDe(error = ""): Motivo {
  if (/zapsign/i.test(error)) return "firma";
  if (/throttl|toomany|limit|quota|\(429\)/i.test(error)) return "limite";
  if (/address|domain|BadRequest/i.test(error) && !/not verified/i.test(error)) return "direccion";
  if (/rejected|not verified|suspended|\(403\)|AccessDenied/i.test(error)) return "rechazo";
  return "servicio";
}

export const ESTADOS = ["por_confirmar", "borrador", "listo", "enviando", "pausado", "enviado"] as const;
export type Estado = (typeof ESTADOS)[number];
export const ESTADO: Record<Estado, { nombre: string; clase: string }> = {
  por_confirmar: { nombre: "Por confirmar", clase: "chip c-no" },
  borrador: { nombre: "Sin probar", clase: "chip c-alerta" },
  listo: { nombre: "Listo para enviar", clase: "chip c-info" },
  enviando: { nombre: "Enviando", clase: "chip c-info" },
  pausado: { nombre: "Pausado", clase: "chip c-alerta" },
  enviado: { nombre: "Enviado", clase: "chip c-si" },
};

export type Cifras = { total: number; enviados: number; fallidos: number; pendientes: number };
export const n = (x: number): string => new Intl.NumberFormat("es", { useGrouping: "always" }).format(x);
export const personas = (x: number): string => `${n(x)} ${x === 1 ? "persona" : "personas"}`;
