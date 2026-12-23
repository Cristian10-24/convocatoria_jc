// Correos de la fase 2: el que lleva usuario, contraseña y enlace, y el que solo lleva un enlace nuevo a la página. Todo su
// texto está aquí; el marco es el común de los correos. Las credenciales van solo en el primero y nunca en los registros.
import { CONTACTO, REDES_FUNDACION, urlSitio } from "@/shared/config/sitio";
import type { PaisSlug } from "@/shared/config/paises";
import { boton, conMarca, enlaceTexto, fuerte, marcoHtml, parrafo, pieTexto, recuadroDatos, type Pie } from "@/shared/notificaciones/marco";
import type { Correo } from "@/shared/notificaciones/notificador";
import type { Credenciales } from "../cifrado";
import { fechasFase2, HORAS_ENLACE, tratoDe, type Dias, type Texto } from "./config";

export const TEXTOS_ACCESO = {
  asunto: "Pasaste a la fase 2: haz tu prueba · Jóvenes creaTIvos",
  asuntoVos: "Pasaste a la fase 2: hacé tu prueba · Jóvenes creaTIvos",
  titulo: "Pasaste a la fase 2",
  resumen: { tu: "Aquí están tu usuario y tu contraseña para la prueba.", vos: "Acá están tu usuario y tu contraseña para la prueba." },
  tareas: "Ahora te faltan dos tareas: una prueba de 10 minutos y dos preguntas cortas.",
  plazo: { tu: "Tienes desde el {desde} hasta el {hasta} a las {hora} (hora de Colombia).", vos: "Tenés desde el {desde} hasta el {hasta} a las {hora} (hora de Colombia)." },
  prueba: { tu: "La prueba se hace de una sola vez. Busca un lugar tranquilo, con buena conexión.", vos: "La prueba se hace de una sola vez. Buscá un lugar tranquilo, con buena conexión." },
  boton: "Abrir la prueba",
  preguntas: { tu: "Las dos preguntas se responden en ", vos: "Las dos preguntas se responden en " },
  pagina: "tu página de la fase 2",
  despues: {
    tu: ". Ahí también ves si tu prueba ya aparece como realizada. El enlace dura {horas} horas; si vence, desde ahí mismo puedes pedir otro.",
    vos: ". Ahí también ves si tu prueba ya aparece como realizada. El enlace dura {horas} horas; si vence, desde ahí mismo podés pedir otro.",
  },
  cuidado: { tu: "Estos datos son solo tuyos: no los compartas ni reenvíes este correo.", vos: "Estos datos son solo tuyos: no los compartas ni reenvíes este correo." },
} as const;

export const TEXTOS_ENLACE = {
  asunto: "Tu enlace a la fase 2 · Jóvenes creaTIvos",
  titulo: "Tu enlace a la fase 2",
  cuerpo: { tu: "Pediste un enlace nuevo para entrar a tu página de la fase 2. Ábrela con este botón:", vos: "Pediste un enlace nuevo para entrar a tu página de la fase 2. Abrila con este botón:" },
  boton: "Ver mi fase 2",
  vence: "El enlace dura {horas} horas. No lo compartas: quien lo abra puede responder por ti.",
  venceVos: "El enlace dura {horas} horas. No lo compartas: quien lo abra puede responder por vos.",
  ajeno: { tu: "Si no lo pediste tú, no tienes que hacer nada.", vos: "Si no lo pediste vos, no tenés que hacer nada." },
} as const;

const COMUNES = {
  inquietud: { tu: "Si tienes alguna inquietud, por favor haz uso de nuestros canales de información.", vos: "Si tenés alguna inquietud, por favor hacé uso de nuestros canales de información." },
  legal: {
    tu: "Recibes este correo porque te inscribiste en la convocatoria Jóvenes creaTIvos con esta dirección. Fundación ROFÉ.",
    vos: "Recibís este correo porque te inscribiste en la convocatoria Jóvenes creaTIvos con esta dirección. Fundación ROFÉ.",
  },
} satisfies Record<string, Texto>;

type Destino = { para: string; nombre: string; pais: PaisSlug; pagina: string };
const pieDe = (pais: PaisSlug): Pie => {
  const trato = tratoDe(pais);
  return { telefono: CONTACTO.telefono, correo: CONTACTO.correo, inquietud: COMUNES.inquietud[trato], redes: REDES_FUNDACION, legal: COMUNES.legal[trato], privacidad: "Política de privacidad" };
};

export function correoAcceso(d: Destino & { acceso: Credenciales; dias: Dias }, sitio = urlSitio()): Correo {
  const T = TEXTOS_ACCESO, trato = tratoDe(d.pais), f = fechasFase2(d.dias, d.pais), pie = pieDe(d.pais);
  const plazo = [T.plazo[trato].replace("{desde}", f.desde).replace("{hasta}", f.hasta).replace("{hora}", f.hora), ...(f.aca ? [`${f.aca}.`] : [])].join(" ");
  const despues = T.despues[trato].replace("{horas}", String(HORAS_ENLACE));
  const datos = [["Usuario", d.acceso.usuario], ["Contraseña", d.acceso.clave]] as const;
  const html = marcoHtml({
    titulo: T.titulo, resumen: T.resumen[trato], pie,
    cuerpo: parrafo(`¡Hola, ${fuerte(d.nombre)}!`) + parrafo(conMarca(T.tareas)) + parrafo(conMarca(plazo)) + parrafo(conMarca(T.prueba[trato])) + recuadroDatos(datos) + boton(T.boton, d.acceso.enlace) +
      parrafo(`${conMarca(T.preguntas[trato])}${enlaceTexto(T.pagina, d.pagina)}${conMarca(despues)}`) + parrafo(conMarca(T.cuidado[trato])),
  }, sitio);
  const texto = [
    T.titulo, "", `¡Hola, ${d.nombre}!`, "", T.tareas, "", plazo, "", T.prueba[trato], "", ...datos.map(([k, v]) => `${k}: ${v}`), `${T.boton}: ${d.acceso.enlace}`, "",
    `${T.preguntas[trato]}${T.pagina}: ${d.pagina}`, despues.slice(2), "", T.cuidado[trato], pieTexto(pie, sitio),
  ].join("\n");
  return { para: d.para, asunto: trato === "vos" ? T.asuntoVos : T.asunto, html, texto, etiqueta: "fase2_acceso" };
}

export function correoEnlace(d: Destino, sitio = urlSitio()): Correo {
  const T = TEXTOS_ENLACE, trato = tratoDe(d.pais), pie = pieDe(d.pais);
  const vence = (trato === "vos" ? T.venceVos : T.vence).replace("{horas}", String(HORAS_ENLACE));
  const html = marcoHtml({
    titulo: T.titulo, resumen: vence, pie,
    cuerpo: parrafo(`¡Hola, ${fuerte(d.nombre)}!`) + parrafo(conMarca(T.cuerpo[trato])) + boton(T.boton, d.pagina) + parrafo(conMarca(vence)) + parrafo(conMarca(T.ajeno[trato])),
  }, sitio);
  const texto = [T.titulo, "", `¡Hola, ${d.nombre}!`, "", T.cuerpo[trato], "", `${T.boton}: ${d.pagina}`, vence, T.ajeno[trato], pieTexto(pie, sitio)].join("\n");
  return { para: d.para, asunto: T.asunto, html, texto, etiqueta: "fase2_enlace" };
}
