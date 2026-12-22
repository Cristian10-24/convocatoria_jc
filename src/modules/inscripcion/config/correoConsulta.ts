// Correo con el enlace para ver la inscripción. Todo el texto está aquí; el marco es el común de los correos.
// Sin datos de la inscripción: solo el nombre. Lo demás se ve al abrir el enlace.
import type { Etapa } from "@/shared/config/convocatoria";
import type { PaisSlug } from "@/shared/config/paises";
import { urlSitio } from "@/shared/config/sitio";
import type { Correo } from "@/shared/notificaciones/notificador";
import { boton, conMarca, fuerte, marcoHtml, parrafo, pieTexto, type Pie } from "@/shared/notificaciones/marco";
import { CONTACTO_CORREO, TEXTOS_CORREO } from "./correo";
import type { Trato } from "./tipos";

const ETAPA_SINGULAR: Record<Etapa, string> = { inscripciones: "inscripción", preinscripciones: "preinscripción" };

export const TEXTOS_CONSULTA = {
  asunto: "Consulta tu {etapa} · Jóvenes creaTIvos",
  titulo: "Consulta tu {etapa}",
  cuerpo: {
    tu: "Pediste ver los datos de tu {etapa} a Jóvenes creaTIvos. Ábrela con este botón:",
    vos: "Pediste ver los datos de tu {etapa} a Jóvenes creaTIvos. Abrila con este botón:",
  },
  boton: "Ver mi {etapa}",
  vence: {
    tu: "El enlace vale {minutos} minutos. No lo compartas: quien lo abra puede ver tus datos.",
    vos: "El enlace vale {minutos} minutos. No lo compartas: quien lo abra puede ver tus datos.",
  },
  ajeno: { tu: "Si no lo pediste tú, no tienes que hacer nada.", vos: "Si no lo pediste vos, no tenés que hacer nada." },
  legal: {
    tu: "Recibes este correo porque alguien pidió ver la inscripción registrada con esta dirección. Fundación ROFÉ.",
    vos: "Recibís este correo porque alguien pidió ver la inscripción registrada con esta dirección. Fundación ROFÉ.",
  },
} as const;

type Datos = { para: string; nombre: string; trato: Trato; etapa: Etapa; paisSlug: PaisSlug; minutos: number; enlace: string };

export function correoConsulta(d: Datos, sitio = urlSitio()): Correo {
  const T = TEXTOS_CONSULTA;
  const tx = (x: string | { tu: string; vos: string }) =>
    (typeof x === "string" ? x : x[d.trato]).replace("{etapa}", ETAPA_SINGULAR[d.etapa]).replace("{minutos}", String(d.minutos));
  const pie: Pie = {
    telefono: CONTACTO_CORREO.porPais[d.paisSlug]?.telefono ?? CONTACTO_CORREO.telefono,
    correo: CONTACTO_CORREO.correo,
    inquietud: tx(TEXTOS_CORREO.inquietud),
    redes: CONTACTO_CORREO.redes,
    legal: tx(T.legal),
    privacidad: TEXTOS_CORREO.privacidad,
  };
  const html = marcoHtml(
    {
      titulo: tx(T.titulo),
      resumen: tx(T.vence),
      cuerpo: parrafo(`¡Hola, ${fuerte(d.nombre)}!`) + parrafo(conMarca(tx(T.cuerpo))) + boton(tx(T.boton), d.enlace) + parrafo(tx(T.vence)) + parrafo(tx(T.ajeno)),
      pie,
    },
    sitio,
  );
  const texto = [tx(T.titulo), "", `¡Hola, ${d.nombre}!`, "", tx(T.cuerpo), "", `${tx(T.boton)}: ${d.enlace}`, tx(T.vence), tx(T.ajeno), pieTexto(pie, sitio)].join("\n");
  return { para: d.para, asunto: tx(T.asunto), texto, html, etiqueta: "consulta" };
}
