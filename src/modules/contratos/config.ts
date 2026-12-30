// Contratos y lista de espera: estados, plantillas de ZapSign y textos. Funciones puras: las usan el servidor y el panel.
import { z } from "zod";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS, PAISES, TELEFONO_DE_PAIS, TELEFONOS, type PaisSlug } from "@/shared/config/paises";

export const RUTA = "/admin/seleccion/contratos", ZAPSIGN_WEB = "https://app.zapsign.com.br";
/** Más vieja que esto, la última lectura no sirve para escribirle a alguien ni para pasar un cupo. */
export const FRESCA_MS = 30 * 60_000;

export const MIN_MOTIVO = 10, MAX_MOTIVO = 500;
export type Lugar = { id: string; pais: PaisSlug; nombre: string };
/** Los mínimos que puede pedir una ciudad, con los mismos nombres de la selección final. */
export const METAS = ["muj", "nb", "col", "bac"] as const;
export type Meta = (typeof METAS)[number];
export const UNA_META: Record<Meta, string> = { muj: "una mujer", nb: "una persona no binaria", col: "un estudiante de colegio", bac: "un bachiller" };

// ---------- Estados ----------
/** por: sin empezar. env: llenó sus datos y no ha firmado. una: falta la firma del acudiente. fir: firmado. rec: rechazó. ven: se venció. pas: su cupo pasó a otra persona. */
export const ESTADOS = ["fir", "env", "una", "por", "rec", "ven", "pas"] as const;
export type Estado = (typeof ESTADOS)[number];
export const NOMBRE_ESTADO: Record<Estado, { nombre: string; chip: string }> = {
  fir: { nombre: "Firmado", chip: "chip c-si" }, env: { nombre: "Falta firmar", chip: "chip c-info" }, una: { nombre: "Falta una firma", chip: "chip c-info" }, por: { nombre: "Sin empezar", chip: "chip c-no" },
  rec: { nombre: "Rechazó", chip: "chip c-mal" }, ven: { nombre: "Se venció", chip: "chip c-alerta" }, pas: { nombre: "Pasó el cupo", chip: "chip c-no" },
};
/** Sin haber leído ZapSign, «Sin empezar» sería falso: no se sabe. */
export const vistaEstado = (e: Estado, sinDatos: boolean): { nombre: string; chip: string } => (sinDatos && e === "por" ? { nombre: "Sin datos", chip: "chip c-no" } : NOMBRE_ESTADO[e]);
/** Todavía puede firmar. */
export const falta = (e: Estado): boolean => e === "por" || e === "env" || e === "una";

// ---------- Plantillas ----------
export const EDADES = ["men", "may"] as const;
export type Edad = (typeof EDADES)[number];
/** Van en correos con el nombre de la Fundación: solo se aceptan direcciones seguras de ZapSign. */
export const esDeZapsign = (url: string | null | undefined): url is string => Boolean(url && /^https:\/\/([a-z0-9-]+\.)*zapsign\.(com\.br|co|com)\/\S+$/i.test(url));
/** `lugar` vacío: vale para todo el país. La de una ciudad manda sobre la del país. */
export const Plantilla = z.object({
  pais: z.enum(PAISES), edad: z.enum(EDADES), lugar: z.string().regex(/^([a-z]{2,3}\|[a-z0-9_-]{1,40})?$/),
  url: z.string().trim().max(500).refine(esDeZapsign, "Pega el enlace completo de la plantilla. Empieza por https://app.zapsign"),
}).strict();
export type Plantilla = z.infer<typeof Plantilla>;
export const plantillaDe = (l: readonly Plantilla[], lugar: Pick<Lugar, "id" | "pais">, edad: Edad): Plantilla | undefined =>
  l.find((p) => p.lugar === lugar.id && p.edad === edad) ?? l.find((p) => !p.lugar && p.pais === lugar.pais && p.edad === edad);
export const nombrePlantilla = (p: { pais: PaisSlug; edad: Edad }, ciudad?: string): string => `${ciudad || NOMBRE_PAIS[p.pais]}, ${p.edad === "men" ? "menores de edad" : "mayores de edad"}`;

// ---------- Textos ----------
const numero = new Intl.NumberFormat("es", { useGrouping: "always", maximumFractionDigits: 1 });
export const cifra = (n: number): string => numero.format(n);
export const cuantas = (n: number, uno: string, varios: string): string => `${cifra(n)} ${n === 1 ? uno : varios}`;
export const cuando = (d: Date | number): string => fechaHora(aLocal(typeof d === "number" ? d : d.getTime(), "col"));
/** «… el 13 mar 2027, 3:00 p. m.» ya trae su punto. */
export const conPunto = (t: string): string => (t.endsWith(".") ? t : `${t}.`);
export const anios = (nacimiento: string, hoy: string): number => Number(hoy.slice(0, 4)) - Number(nacimiento.slice(0, 4)) - Number(hoy.slice(5) < nacimiento.slice(5));

/** Solo dígitos, con el indicativo del país si el número no lo trae. Vacío: no sirve para WhatsApp. */
export function numeroWhatsapp(pais: PaisSlug, telefono: string): string {
  const d = telefono.replace(/\D/g, "").replace(/^00/, ""), { indicativo, nacional } = TELEFONOS[TELEFONO_DE_PAIS[pais]];
  if (!d) return "";
  // Un número de otro país se guarda completo, con su «+».
  if (telefono.trim().startsWith("+") || telefono.trim().startsWith("00")) return d;
  const local = d.replace(/^0+/, "");
  return local.length > nacional && local.startsWith(indicativo) ? local : `${indicativo}${local}`;
}
type Mensaje = { nombre: string; yo: string; estado: Estado; acudiente?: string; /** Último día para firmar. */ hasta: string | null; /** El de su plantilla. */ enlace?: string; /** No se sabe si ya firmó. */ sinDatos?: boolean; /** El plazo terminó este día y no se sabe si alcanzó a firmar. */ termino?: string };
export function mensajeWhatsapp({ nombre, yo, estado, acudiente, hasta, enlace, sinDatos, termino }: Mensaje): string {
  const antes = hasta ? ` hasta el ${hasta}` : "", hola = `Hola, ${nombre}. Te escribe ${yo}, de Jóvenes creaTIvos.`;
  if (termino) return `${hola}\n\nEl plazo para firmar tu contrato terminó el ${termino}. ¿Alcanzaste a firmarlo? Cuéntanos para revisarlo.`;
  const que = estado === "una" ? `Ya tenemos tu firma en el contrato. Falta la de tu acudiente${acudiente ? `, ${acudiente}` : ""}. Recuérdale que puede firmar${antes}.`
    : estado === "env" ? `Ya llenaste tus datos, pero falta tu firma en el contrato. Puedes firmarlo${antes}.`
      : enlace ? `Falta llenar y firmar tu contrato. Puedes hacerlo aquí${antes}:\n${enlace}` : `Falta llenar y firmar tu contrato. Puedes hacerlo${antes}, con el enlace que te llegó por correo.`;
  return `${hola}\n\n${que}${sinDatos && estado === "por" ? "\n\nSi ya lo firmaste, no tienes que hacer nada más." : ""}\n\n¿Necesitas ayuda?`;
}
