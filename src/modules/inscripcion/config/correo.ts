// Correo de confirmación de la inscripción: TODO su texto está en este archivo (asunto, saludo, pasos, pie).
// El marco (colores, logo y pie de contacto) es el común de los correos (src/shared/notificaciones/marco.ts).
// Vista previa local: `npm run correo:vista` (genera los HTML en .vista-correo/).
//
// Reglas: tú / vos según el país; el nombre de la etapa según el país ("preinscripción" en Uruguay); sin datos
// sensibles (ni documento, ni dirección, ni teléfono). Al adulto responsable solo se le nombra a la persona menor.
import type { Etapa } from "@/shared/config/convocatoria";
import type { Correo } from "@/shared/notificaciones/notificador";
import { destacado, escapar, fuerte, lista, marcoHtml, parrafo, pieTexto, subtitulo } from "@/shared/notificaciones/marco";
import type { Trato } from "./tipos";

/** Singular de la etapa para el correo. */
const ETAPA_SINGULAR: Record<Etapa, string> = { inscripciones: "inscripción", preinscripciones: "preinscripción" };

type Txt = { tu: string; vos: string };
const t = (x: Txt | string, trato: Trato) => (typeof x === "string" ? x : x[trato]);
/** Reemplaza {clave} por su valor (sin escapar: escapar al armar el HTML). */
const llenar = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? `{${k}}`);

export const TEXTOS_CORREO = {
  persona: {
    asunto: "Recibimos tu {etapa} · Jóvenes creaTIvos",
    titulo: "¡Recibimos tu {etapa}!",
    resumen: "Tu número de {etapa} es {radicado}.",
    saludo: "Hola, {nombre}:",
    cuerpo: {
      tu: "Tu {etapa} a Jóvenes creaTIvos {anio} en {pais} quedó registrada. ¡Gracias por postularte!",
      vos: "Tu {etapa} a Jóvenes creaTIvos {anio} en {pais} quedó registrada. ¡Gracias por postularte!",
    },
    guardar: {
      tu: "Guarda este número: para cualquier consulta puedes usarlo, o tu número de documento, escribiéndonos.",
      vos: "Guardá este número: para cualquier consulta podés usarlo, o tu número de documento, escribiéndonos.",
    },
    pasosTitulo: "Próximos pasos",
    pasos: [
      { tu: "Revisamos tu {etapa} y validamos que cumplas los requisitos.", vos: "Revisamos tu {etapa} y validamos que cumplas los requisitos." },
      { tu: "Te contactaremos por WhatsApp o correo con los siguientes pasos.", vos: "Te vamos a contactar por WhatsApp o correo con los siguientes pasos." },
      { tu: "El programa inicia en marzo de {anio}: el cronograma detallado te llegará por correo.", vos: "El programa inicia en marzo de {anio}: el cronograma detallado te va a llegar por correo." },
    ],
    pie: {
      tu: "Recibes este correo porque te inscribiste en la convocatoria Jóvenes creaTIvos. Si no fuiste tú, escríbenos.",
      vos: "Recibís este correo porque te inscribiste en la convocatoria Jóvenes creaTIvos. Si no fuiste vos, escribinos.",
    },
  },
  adulto: {
    asunto: "Recibimos la {etapa} de {nombre} · Jóvenes creaTIvos",
    titulo: "Recibimos la {etapa} de {nombre}",
    resumen: "Número de {etapa}: {radicado}.",
    saludo: "Hola, {adulto}:",
    cuerpo: {
      tu: "Te escribimos porque figuras como adulto responsable de {nombre} en su {etapa} a Jóvenes creaTIvos {anio} en {pais}. La {etapa} quedó registrada.",
      vos: "Te escribimos porque figurás como adulto responsable de {nombre} en su {etapa} a Jóvenes creaTIvos {anio} en {pais}. La {etapa} quedó registrada.",
    },
    guardar: {
      tu: "Para cualquier consulta sobre esta {etapa}, escríbenos indicando este número.",
      vos: "Para cualquier consulta sobre esta {etapa}, escribinos indicando este número.",
    },
    pasosTitulo: "Próximos pasos",
    pasos: [
      { tu: "Revisamos la {etapa} y validamos los requisitos.", vos: "Revisamos la {etapa} y validamos los requisitos." },
      { tu: "Contactaremos a {nombre} por WhatsApp o correo con los siguientes pasos.", vos: "Vamos a contactar a {nombre} por WhatsApp o correo con los siguientes pasos." },
      { tu: "El programa inicia en marzo de {anio}.", vos: "El programa inicia en marzo de {anio}." },
    ],
    pie: {
      tu: "Recibes este correo porque tu dirección figura como la del adulto responsable en esta {etapa}. Si no reconoces esta {etapa}, escríbenos.",
      vos: "Recibís este correo porque tu dirección figura como la del adulto responsable en esta {etapa}. Si no reconocés esta {etapa}, escribinos.",
    },
  },
  rotuloNumero: "Número de {etapa}",
  dudas: { tu: "¿Dudas? Escríbenos a", vos: "¿Dudas? Escribinos a" },
} as const;

export type DatosConfirmacion = {
  para: string;
  /** "persona": quien se inscribió. "adulto": el adulto responsable de una persona menor (envío aparte). */
  destinatario: "persona" | "adulto";
  trato: Trato;
  etapa: Etapa;
  /** Nombre del país ("Uruguay"). */
  pais: string;
  /** Año de la cohorte ("2027"). */
  anio: string;
  radicado: string;
  /** Nombres (sin apellidos) de quien se inscribió. */
  nombre: string;
  /** Nombres del adulto responsable (solo en el correo al adulto). */
  adulto?: string;
};

export function correoConfirmacion(d: DatosConfirmacion): Correo {
  const T = d.destinatario === "adulto" ? TEXTOS_CORREO.adulto : TEXTOS_CORREO.persona;
  const etapa = ETAPA_SINGULAR[d.etapa];
  const v = { etapa, pais: d.pais, anio: d.anio, radicado: d.radicado, nombre: d.nombre, adulto: d.adulto ?? "" };
  const tx = (x: Txt | string) => llenar(t(x, d.trato), v);
  const titulo = tx(T.titulo);
  const rotulo = tx(TEXTOS_CORREO.rotuloNumero);
  const rotuloMayus = rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
  const pasos = T.pasos.map(tx);
  const pie = tx(T.pie);
  const saludo = d.destinatario === "adulto" && !d.adulto ? "Hola:" : tx(T.saludo);

  // El nombre de la persona va en negrita en el cuerpo HTML.
  const cuerpoHtml = escapar(tx(T.cuerpo)).replace(escapar(d.nombre), fuerte(d.nombre));

  const html = marcoHtml({
    titulo,
    resumen: tx(T.resumen),
    cuerpo:
      parrafo(escapar(saludo)) +
      parrafo(cuerpoHtml) +
      destacado(rotuloMayus, d.radicado) +
      parrafo(escapar(tx(T.guardar))) +
      subtitulo(T.pasosTitulo) +
      lista(pasos),
    pie,
    dudas: t(TEXTOS_CORREO.dudas, d.trato),
  });

  const texto = [
    saludo,
    "",
    tx(T.cuerpo),
    "",
    `${rotuloMayus}: ${d.radicado}`,
    tx(T.guardar),
    "",
    `${T.pasosTitulo}:`,
    ...pasos.map((p, i) => `${i + 1}. ${p}`),
    pieTexto(pie),
  ].join("\n");

  return { para: d.para, asunto: tx(T.asunto), texto, html, etiqueta: d.destinatario === "adulto" ? "confirmacion-adulto" : "confirmacion" };
}
