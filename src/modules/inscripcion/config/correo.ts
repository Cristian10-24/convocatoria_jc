// Correo de confirmación de la inscripción: TODO su texto y los datos de contacto están en este archivo (asunto,
// títulos, pasos, botón, pie). El marco visual (banner, colores del manual, pie gris) está en
// src/shared/notificaciones/marco.ts. Vista previa local: `npm run correo:vista` (genera .vista-correo/).
//
// Reglas: tú / vos según el país; el nombre de la etapa según el país ("preinscripción" en Uruguay); sin datos
// sensibles (ni documento, ni dirección, ni teléfono). Al adulto responsable solo se le nombra a la persona menor.
// "Jóvenes creaTIvos" lleva el TI en naranja en el HTML (marco.ts lo pinta); en el asunto y el texto plano, sin color.
import type { Etapa } from "@/shared/config/convocatoria";
import { SEGMENTO_URL, type PaisSlug } from "@/shared/config/paises";
import { CONTACTO, REDES_FUNDACION, urlSitio } from "@/shared/config/sitio";
import type { Correo } from "@/shared/notificaciones/notificador";
import { boton, conMarca, destacado, escapar, fuerte, marcoHtml, parrafo, pasos, pieTexto, subtitulo, type Pie } from "@/shared/notificaciones/marco";
import type { Trato } from "./tipos";

/** Datos de contacto del pie. El teléfono es común; se puede sobrescribir por país en `porPais`. */
export const CONTACTO_CORREO = {
  telefono: "+57 322 433 77 76",
  correo: CONTACTO.correo,
  redes: REDES_FUNDACION,
  porPais: {} as Partial<Record<PaisSlug, { telefono?: string }>>,
};

/**
 * Cuándo inicia la segunda fase en cada país (va en el paso 2: "A {segundaFase} inicia la segunda fase…").
 * Un país sin valor muestra el paso 2 sin fecha.
 */
export const SEGUNDA_FASE: Partial<Record<PaisSlug, string>> = {
  uy: "mediados de febrero de 2027",
};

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
    saludo: "¡Hola, {nombre}!",
    cuerpo: "Tu {etapa} a Jóvenes creaTIvos {anio} en {pais} quedó registrada. ¡Gracias por postularte!",
    guardar: {
      tu: "Guarda este número: para cualquier consulta puedes usarlo, o tu número de documento, escribiéndonos.",
      vos: "Guardá este número: para cualquier consulta podés usarlo, o tu número de documento, escribiéndonos.",
    },
    pasos: {
      revision: { tu: "Revisamos tu {etapa} y validamos que cumplas los requisitos.", vos: "Revisamos tu {etapa} y validamos que cumplás los requisitos." },
      contacto: {
        // {segundaFase}: valor del país en SEGUNDA_FASE. Sin fecha se usa `sinFecha`.
        conFecha: {
          tu: "A {segundaFase} inicia la segunda fase: en ese momento te contactaremos por WhatsApp o correo para indicarte cuál es el siguiente paso.",
          vos: "A {segundaFase} inicia la segunda fase: en ese momento te vamos a contactar por WhatsApp o correo para indicarte cuál es el siguiente paso.",
        },
        sinFecha: {
          tu: "Te contactaremos por WhatsApp o correo para indicarte cuál es el siguiente paso.",
          vos: "Te vamos a contactar por WhatsApp o correo para indicarte cuál es el siguiente paso.",
        },
      },
      inicio: "El programa inicia en marzo de {anio}.",
    },
    legal: {
      tu: "Recibes este correo porque te inscribiste en la convocatoria Jóvenes creaTIvos. Fundación ROFÉ.",
      vos: "Recibís este correo porque te inscribiste en la convocatoria Jóvenes creaTIvos. Fundación ROFÉ.",
    },
  },
  adulto: {
    asunto: "Recibimos la {etapa} de {nombre} · Jóvenes creaTIvos",
    titulo: "Recibimos la {etapa} de {nombre}",
    resumen: "Número de {etapa}: {radicado}.",
    saludo: "¡Hola, {adulto}!",
    cuerpo: {
      tu: "Te escribimos porque figuras como adulto responsable de {nombre} en su {etapa} a Jóvenes creaTIvos {anio} en {pais}. La {etapa} quedó registrada.",
      vos: "Te escribimos porque figurás como adulto responsable de {nombre} en su {etapa} a Jóvenes creaTIvos {anio} en {pais}. La {etapa} quedó registrada.",
    },
    guardar: {
      tu: "Para cualquier consulta sobre esta {etapa}, escríbenos indicando este número.",
      vos: "Para cualquier consulta sobre esta {etapa}, escribinos indicando este número.",
    },
    pasos: {
      revision: "Revisamos la {etapa} y validamos los requisitos.",
      contacto: {
        conFecha: {
          tu: "A {segundaFase} inicia la segunda fase: en ese momento contactaremos a {nombre} por WhatsApp o correo para indicarle el siguiente paso.",
          vos: "A {segundaFase} inicia la segunda fase: en ese momento vamos a contactar a {nombre} por WhatsApp o correo para indicarle el siguiente paso.",
        },
        sinFecha: {
          tu: "Contactaremos a {nombre} por WhatsApp o correo para indicarle el siguiente paso.",
          vos: "Vamos a contactar a {nombre} por WhatsApp o correo para indicarle el siguiente paso.",
        },
      },
      inicio: "El programa inicia en marzo de {anio}.",
    },
    legal: {
      tu: "Recibes este correo porque tu dirección figura como la del adulto responsable en una inscripción a la convocatoria Jóvenes creaTIvos. Fundación ROFÉ.",
      vos: "Recibís este correo porque tu dirección figura como la del adulto responsable en una inscripción a la convocatoria Jóvenes creaTIvos. Fundación ROFÉ.",
    },
  },
  rotuloNumero: "Número de {etapa}",
  pasosTitulo: "Próximos pasos",
  boton: { tu: "Conoce el programa", vos: "Conocé el programa" },
  inquietud: {
    tu: "Si tienes alguna inquietud, por favor haz uso de nuestros canales de información.",
    vos: "Si tenés alguna inquietud, por favor hacé uso de nuestros canales de información.",
  },
  privacidad: "Política de privacidad",
} as const;

export type DatosConfirmacion = {
  para: string;
  /** "persona": quien se inscribió. "adulto": el adulto responsable de una persona menor (envío aparte). */
  destinatario: "persona" | "adulto";
  trato: Trato;
  etapa: Etapa;
  /** País de la convocatoria: arma el enlace del botón (landing del país) y el teléfono del pie. */
  paisSlug: PaisSlug;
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

export function correoConfirmacion(d: DatosConfirmacion, sitio = urlSitio()): Correo {
  const T = d.destinatario === "adulto" ? TEXTOS_CORREO.adulto : TEXTOS_CORREO.persona;
  const etapa = ETAPA_SINGULAR[d.etapa];
  const segundaFase = SEGUNDA_FASE[d.paisSlug];
  const v = { etapa, pais: d.pais, anio: d.anio, radicado: d.radicado, nombre: d.nombre, adulto: d.adulto ?? "", segundaFase: segundaFase ?? "" };
  const tx = (x: Txt | string) => llenar(t(x, d.trato), v);
  const rotulo = tx(TEXTOS_CORREO.rotuloNumero);
  const rotuloMayus = rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
  const listaPasos = [T.pasos.revision, segundaFase ? T.pasos.contacto.conFecha : T.pasos.contacto.sinFecha, T.pasos.inicio].map(tx);
  const enlace = `${sitio}/${SEGMENTO_URL[d.paisSlug]}`;
  const textoBoton = t(TEXTOS_CORREO.boton, d.trato);
  const pie: Pie = {
    telefono: CONTACTO_CORREO.porPais[d.paisSlug]?.telefono ?? CONTACTO_CORREO.telefono,
    correo: CONTACTO_CORREO.correo,
    inquietud: t(TEXTOS_CORREO.inquietud, d.trato),
    redes: CONTACTO_CORREO.redes,
    legal: tx(T.legal),
    privacidad: TEXTOS_CORREO.privacidad,
  };

  // Saludo con el nombre en negrita: "¡Hola, **María José**!". Sin nombre del adulto, "¡Hola!".
  const quien = d.destinatario === "adulto" ? d.adulto : d.nombre;
  const saludoTexto = quien ? tx(T.saludo) : "¡Hola!";
  const saludoHtml = quien ? `¡Hola, ${fuerte(quien)}!` : "¡Hola!";
  // En el cuerpo, el nombre de la persona va en negrita.
  const cuerpoHtml = conMarca(tx(T.cuerpo)).replace(escapar(d.nombre), fuerte(d.nombre));

  const html = marcoHtml(
    {
      titulo: tx(T.titulo),
      resumen: tx(T.resumen),
      cuerpo:
        parrafo(saludoHtml) +
        parrafo(cuerpoHtml) +
        destacado(rotuloMayus, d.radicado) +
        parrafo(conMarca(tx(T.guardar))) +
        subtitulo(TEXTOS_CORREO.pasosTitulo) +
        pasos(listaPasos) +
        boton(textoBoton, enlace),
      pie,
    },
    sitio,
  );

  const texto = [
    tx(T.titulo),
    "",
    saludoTexto,
    "",
    tx(T.cuerpo),
    "",
    `${rotuloMayus}: ${d.radicado}`,
    tx(T.guardar),
    "",
    `${TEXTOS_CORREO.pasosTitulo}:`,
    ...listaPasos.map((p, i) => `${i + 1}. ${p}`),
    "",
    `${textoBoton}: ${enlace}`,
    pieTexto(pie, sitio),
  ].join("\n");

  return { para: d.para, asunto: tx(T.asunto), texto, html, etiqueta: d.destinatario === "adulto" ? "confirmacion-adulto" : "confirmacion" };
}
