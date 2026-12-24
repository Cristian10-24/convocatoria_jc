// Correos de la fase 2: el que lleva usuario, contraseña y enlace, y el que solo lleva un enlace nuevo a la página. El
// texto del primero se edita en Correos › Plantillas; el del segundo está aquí. Las credenciales van solo en el primero y nunca en los registros.
import { CONTACTO, REDES_FUNDACION, urlSitio } from "@/shared/config/sitio";
import { diaDe, fechaHora } from "@/shared/config/calendario";
import type { PaisSlug } from "@/shared/config/paises";
import { boton, conMarca, fuerte, marcoHtml, parrafo, pieTexto, type Pie } from "@/shared/notificaciones/marco";
import { armarCorreo } from "@/shared/correos/armar";
import { ACCESO, type Texto } from "@/shared/correos/plantillas";
import type { Correo } from "@/shared/notificaciones/notificador";
import type { Credenciales } from "../cifrado";
import { HORAS_ENLACE, momentoFase2, tratoDe, type Dias, type Texto as Tratos } from "./config";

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
} satisfies Record<string, Tratos>;

type Destino = { para: string; nombre: string; pais: PaisSlug; pagina: string };
const pieDe = (pais: PaisSlug): Pie => {
  const trato = tratoDe(pais);
  return { telefono: CONTACTO.telefono, correo: CONTACTO.correo, inquietud: COMUNES.inquietud[trato], redes: REDES_FUNDACION, legal: COMUNES.legal[trato], privacidad: "Política de privacidad" };
};

export type MensajeAcceso = { texto: Texto; dias: Dias };
/** El correo con los accesos. Su texto se edita en el panel; el enlace de la prueba y el de la página los pone la app. */
export function correoAcceso(d: Omit<Destino, "pais"> & { ciudad: string; acceso: Credenciales; mensaje: MensajeAcceso }, ahora = Date.now(), sitio = urlSitio()): Correo {
  const { texto, dias } = d.mensaje;
  return armarCorreo(ACCESO, texto, { nombre: d.nombre, ciudad: d.ciudad, "fecha límite": fechaHora(`${dias.fin}T23:59`), usuario: d.acceso.usuario, "contraseña": d.acceso.clave },
    { para: d.para, enlace: d.acceso.enlace, pagina: d.pagina, ...(momentoFase2(dias, ahora) === "antes" ? { desde: diaDe(`${dias.inicio}T00:00`) } : {}) }, sitio);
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
