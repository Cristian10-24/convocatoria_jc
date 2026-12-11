// Correo de recordatorio para quien empezó la inscripción y no la terminó. Todo el texto está aquí; el marco
// (banner, colores del manual, pie gris) es el común de los correos (src/shared/notificaciones/marco.ts).
// Tú / vos según el país; sin datos sensibles: solo el nombre.
import type { Etapa } from "@/shared/config/convocatoria";
import type { PaisSlug } from "@/shared/config/paises";
import { urlSitio } from "@/shared/config/sitio";
import type { Correo } from "@/shared/notificaciones/notificador";
import { boton, conMarca, fuerte, marcoHtml, parrafo, pieTexto, type Pie } from "@/shared/notificaciones/marco";
import { CONTACTO_CORREO } from "./correo";
import type { Trato } from "./tipos";

const ETAPA_SINGULAR: Record<Etapa, string> = { inscripciones: "inscripción", preinscripciones: "preinscripción" };
type Txt = { tu: string; vos: string };
const t = (x: Txt | string, trato: Trato) => (typeof x === "string" ? x : x[trato]);
const llenar = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? `{${k}}`);

export const TEXTOS_RECORDATORIO = {
  asunto: { tu: "Te falta poco para terminar tu {etapa} · Jóvenes creaTIvos", vos: "Te falta poco para terminar tu {etapa} · Jóvenes creaTIvos" },
  titulo: "Tu {etapa} está a medio camino",
  resumen: { tu: "Retoma tu {etapa} desde donde la dejaste.", vos: "Retomá tu {etapa} desde donde la dejaste." },
  saludo: "¡Hola, {nombre}!",
  cuerpo: {
    tu: "Empezaste tu {etapa} a Jóvenes creaTIvos {anio} en {pais}, pero todavía no la terminaste. Guardamos tus datos de contacto para que no tengas que escribirlos de nuevo.",
    vos: "Empezaste tu {etapa} a Jóvenes creaTIvos {anio} en {pais}, pero todavía no la terminaste. Guardamos tus datos de contacto para que no tengas que escribirlos de nuevo.",
  },
  cierre: { tu: "Las {etapas} cierran el {cierre}. ¡Te esperamos!", vos: "Las {etapas} cierran el {cierre}. ¡Te esperamos!" },
  sinCierre: "¡Te esperamos!",
  boton: { tu: "Retomar mi {etapa}", vos: "Retomar mi {etapa}" },
  vence: { tu: "El enlace vale 7 días. Si vence, puedes empezar de nuevo desde la página de la convocatoria.", vos: "El enlace vale 7 días. Si vence, podés empezar de nuevo desde la página de la convocatoria." },
  legal: {
    tu: "Recibes este correo porque empezaste una inscripción en la convocatoria Jóvenes creaTIvos y nos dejaste tu correo. Fundación ROFÉ.",
    vos: "Recibís este correo porque empezaste una inscripción en la convocatoria Jóvenes creaTIvos y nos dejaste tu correo. Fundación ROFÉ.",
  },
  baja: "No quiero recibir más recordatorios",
  inquietud: {
    tu: "Si tienes alguna inquietud, por favor haz uso de nuestros canales de información.",
    vos: "Si tenés alguna inquietud, por favor hacé uso de nuestros canales de información.",
  },
  /** Mensaje de WhatsApp para enviar a mano desde el panel. */
  whatsapp: {
    tu: "¡Hola, {nombre}! Somos Jóvenes creaTIvos. Vimos que empezaste tu {etapa} y no la terminaste. Puedes retomarla aquí (el enlace vale 7 días): {enlace}",
    vos: "¡Hola, {nombre}! Somos Jóvenes creaTIvos. Vimos que empezaste tu {etapa} y no la terminaste. Podés retomarla acá (el enlace vale 7 días): {enlace}",
  },
} as const;

export type DatosRecordatorio = {
  para: string;
  nombre: string;
  trato: Trato;
  etapa: Etapa;
  paisSlug: PaisSlug;
  pais: string;
  anio: string;
  /** "18 de diciembre" (ya formateado), o undefined si el país no tiene fecha de cierre. */
  cierre?: string;
  enlaceRetomar: string;
  enlaceBaja: string;
};

export function correoRecordatorio(d: DatosRecordatorio, sitio = urlSitio()): Correo {
  const etapa = ETAPA_SINGULAR[d.etapa];
  const v = { etapa, etapas: d.etapa, pais: d.pais, anio: d.anio, nombre: d.nombre, cierre: d.cierre ?? "" };
  const tx = (x: Txt | string) => llenar(t(x, d.trato), v);
  const pie: Pie = {
    telefono: CONTACTO_CORREO.porPais[d.paisSlug]?.telefono ?? CONTACTO_CORREO.telefono,
    correo: CONTACTO_CORREO.correo,
    inquietud: t(TEXTOS_RECORDATORIO.inquietud, d.trato),
    redes: CONTACTO_CORREO.redes,
    legal: tx(TEXTOS_RECORDATORIO.legal),
    privacidad: "Política de privacidad",
    baja: { texto: TEXTOS_RECORDATORIO.baja, url: d.enlaceBaja },
  };
  const cierre = d.cierre ? tx(TEXTOS_RECORDATORIO.cierre) : TEXTOS_RECORDATORIO.sinCierre;
  const html = marcoHtml(
    {
      titulo: tx(TEXTOS_RECORDATORIO.titulo),
      resumen: tx(TEXTOS_RECORDATORIO.resumen),
      cuerpo:
        parrafo(`¡Hola, ${fuerte(d.nombre)}!`) +
        parrafo(conMarca(tx(TEXTOS_RECORDATORIO.cuerpo))) +
        boton(tx(TEXTOS_RECORDATORIO.boton), d.enlaceRetomar) +
        parrafo(conMarca(cierre)) +
        parrafo(conMarca(t(TEXTOS_RECORDATORIO.vence, d.trato))),
      pie,
    },
    sitio,
  );
  const texto = [
    tx(TEXTOS_RECORDATORIO.titulo), "", tx(TEXTOS_RECORDATORIO.saludo), "", tx(TEXTOS_RECORDATORIO.cuerpo), "",
    `${tx(TEXTOS_RECORDATORIO.boton)}: ${d.enlaceRetomar}`, t(TEXTOS_RECORDATORIO.vence, d.trato), "", cierre,
    pieTexto(pie, sitio),
  ].join("\n");
  return { para: d.para, asunto: tx(TEXTOS_RECORDATORIO.asunto), texto, html, etiqueta: "recordatorio" };
}

export function mensajeWhatsapp(d: { nombre: string; trato: Trato; etapa: Etapa; enlace: string }): string {
  return llenar(t(TEXTOS_RECORDATORIO.whatsapp, d.trato), { nombre: d.nombre, etapa: ETAPA_SINGULAR[d.etapa], enlace: d.enlace });
}
