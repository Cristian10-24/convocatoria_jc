// Arma el correo de una fase con el texto del panel y los datos de una persona. Lo usan el envío, la prueba y la vista previa:
// lo que se ve antes de enviar es lo que llega. Todo valor se escapa: un nombre no puede meter HTML.
import { CONTACTO, REDES_FUNDACION, urlSitio } from "@/shared/config/sitio";
import { boton, conMarca, enlaceTexto, marcoHtml, parrafo, pieTexto, recuadroDatos, type Pie } from "@/shared/notificaciones/marco";
import type { Correo } from "@/shared/notificaciones/notificador";
import { ACCESO, partes, type Campo, type Clave, type Texto } from "./plantillas";

export type Datos = Partial<Record<Campo, string>>;
export type Extras = {
  /** Adónde lleva el botón. */
  enlace?: string;
  /** Página de la fase 2: va en el correo con los accesos, para responder las dos preguntas. */
  pagina?: string;
  /** La fase todavía no abre: desde cuándo se puede entrar. */
  desde?: string;
  /** Para no recibir más recordatorios. */
  baja?: string;
};

const LEGAL = {
  persona: "Recibes este correo porque te inscribiste en la convocatoria Jóvenes creaTIvos con esta dirección. Fundación ROFÉ.",
  acudiente: "Recibes este correo porque una persona menor de edad te registró como su acudiente en la convocatoria Jóvenes creaTIvos. Fundación ROFÉ.",
  incompleta: "Recibes este correo porque empezaste una inscripción en la convocatoria Jóvenes creaTIvos y nos dejaste tu correo. Fundación ROFÉ.",
} as const;
const PREGUNTAS = { antes: "Las dos preguntas se responden en ", pagina: "tu página de la fase 2", despues: ". El enlace dura 48 horas; si vence, desde ahí mismo puedes pedir otro." } as const;

function llenar(t: string, d: Datos): string {
  return t
    // En una sola pasada: un nombre que traiga llaves queda como texto. Sin nombre (un avance muy viejo), el saludo queda «Hola:».
    .replace(/(,?[ ]?)\{([^{}]*)\}/g, (todo, antes: string, c: Campo) => (d[c] ? antes + d[c] : c === "nombre" || c === "acudiente" ? "" : todo))
    // «Hasta el 22 feb, 11:59 p. m..»: la hora ya trae su punto.
    .replace(/([ap]\.\u00a0m\.)\./g, "$1");
}
/** Una línea «Usuario: {usuario}»: va en el recuadro, con letra de ancho fijo para no confundir l, I y 1. */
const CREDENCIAL = /^([^{}\n:]{1,40}):[ ]*\{(usuario|contraseña)\}$/;

export function armarCorreo(clave: Clave, t: Texto, d: Datos, x: Extras & { para: string }, sitio = urlSitio()): Correo {
  const asunto = llenar(t.asunto, d).replace(/\s+/g, " ").trim(), rotulo = t.boton.trim();
  const html: string[] = [], texto: string[] = [];
  const cierre = () => {
    if (x.desde) { const p = `Puedes empezar desde el ${x.desde}.`; html.push(parrafo(conMarca(p))); texto.push(p); }
    if (rotulo && x.enlace) { html.push(boton(rotulo, x.enlace)); texto.push(`${rotulo}: ${x.enlace}`); }
    if (x.pagina) {
      html.push(parrafo(`${conMarca(PREGUNTAS.antes)}${enlaceTexto(PREGUNTAS.pagina, x.pagina)}${conMarca(PREGUNTAS.despues)}`));
      texto.push(`${PREGUNTAS.antes}${PREGUNTAS.pagina}: ${x.pagina}`, PREGUNTAS.despues.slice(2));
    }
  };
  for (const p of t.cuerpo.replace(/\r/g, "").split(/\n{2,}/).map((s) => s.trim()).filter(Boolean)) {
    const datos = p.split("\n").map((l) => CREDENCIAL.exec(l.trim()));
    if (datos.every((m) => m !== null)) {
      const filas = datos.map((m) => [m[1]!.trim(), d[m[2] as Campo] ?? ""] as const);
      html.push(recuadroDatos(filas));
      texto.push(filas.map(([k, v]) => `${k}: ${v}`).join("\n"));
    } else {
      // Los valores se ponen sobre el texto ya separado: lo que escribió la persona nunca se interpreta.
      html.push(parrafo(p.split("\n").map((l) => conMarca(llenar(l, d))).join("<br>")));
      texto.push(llenar(p, d));
    }
  }
  cierre();
  const { grupo } = partes(clave);
  const pie: Pie = {
    telefono: CONTACTO.telefono, correo: CONTACTO.correo, inquietud: "Si tienes alguna inquietud, por favor haz uso de nuestros canales de información.", redes: REDES_FUNDACION,
    legal: x.baja ? LEGAL.incompleta : grupo === "acu" ? LEGAL.acudiente : LEGAL.persona, privacidad: "Política de privacidad",
    ...(x.baja ? { baja: { texto: "No quiero recibir más recordatorios", url: x.baja } } : {}),
  };
  // La vista previa del buzón nunca adelanta el usuario ni la contraseña.
  const resumen = clave === ACCESO ? "Aquí están tu usuario y tu contraseña para la prueba." : (texto.find((p, i) => i > 0 && p.length > 20) ?? asunto).slice(0, 140);
  return { para: x.para, asunto, html: marcoHtml({ titulo: asunto, resumen, cuerpo: html.join(""), pie }, sitio), texto: [asunto, "", ...texto.flatMap((p) => [p, ""]), pieTexto(pie, sitio)].join("\n"), etiqueta: `fase_${clave.replace("-", "_")}` };
}

/** Datos inventados para la vista previa y la prueba. */
export const EJEMPLO: Datos = { nombre: "Lucía", acudiente: "Marta", ciudad: "Cali", cita: "jueves 25 de febrero a las 8:20\u00a0a.\u00a0m. (hora de Colombia)", usuario: "ejemplo-1204", "contraseña": "Clave-5821" };
export const EXTRAS_EJEMPLO = (clave: Clave, enlace: string): Extras => ({ enlace, ...(clave === ACCESO ? { pagina: enlace } : {}), ...(clave === "f1-rec" ? { baja: enlace } : {}) });
