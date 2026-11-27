// Correo de "Olvidé mi contraseña" del panel. Textos aquí; el marco (banner, colores del manual, pie) es el común.
import { CONTACTO } from "@/shared/config/sitio";
import type { Correo } from "@/shared/notificaciones/notificador";
import { boton, escapar, fuerte, marcoHtml, parrafo, pieTexto, type Pie } from "@/shared/notificaciones/marco";

export function correoRestablecer(e: { correo: string; nombre: string; enlace: string; minutos: number }): Correo {
  const asunto = "Restablece tu contraseña del panel · Jóvenes creaTIvos";
  const pie: Pie = {
    correo: CONTACTO.correo,
    legal: "Recibes este correo porque alguien pidió restablecer la contraseña de tu cuenta del panel de inscripciones de Jóvenes creaTIvos. Fundación ROFÉ.",
  };
  const texto =
    `Hola, ${e.nombre}:\n\nPara crear una contraseña nueva del panel de inscripciones, abre este enlace (vence en ${e.minutos} minutos y sirve una sola vez):\n${e.enlace}\n\n` +
    `Si no lo pediste, ignora este correo: tu contraseña no cambia.\n${pieTexto(pie)}`;
  const html = marcoHtml({
    titulo: "Restablece tu contraseña",
    resumen: `El enlace vence en ${e.minutos} minutos.`,
    cuerpo:
      parrafo(`¡Hola, ${fuerte(e.nombre)}!`) +
      parrafo(escapar(`Para crear una contraseña nueva del panel de inscripciones, usa este botón. Vence en ${e.minutos} minutos y sirve una sola vez.`)) +
      boton("Crear contraseña nueva", e.enlace) +
      parrafo("Si no lo pediste, ignora este correo: tu contraseña no cambia."),
    pie,
  });
  return { para: e.correo, asunto, texto, html, etiqueta: "restablecer-clave" };
}
