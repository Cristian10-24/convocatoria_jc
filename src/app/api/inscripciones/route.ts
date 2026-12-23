// POST /api/inscripciones: recibe una inscripción del formulario público.
// Orden (de lo más barato a lo más caro): mismo origen → tamaño y forma → señales antibots → rate limit por IP
// → Turnstile → reglas de negocio y guardado (service.ts). Responde siempre JSON y nunca se guarda en caché.
// El correo de confirmación sale después de responder (after): nunca demora ni hace fallar la inscripción.
import { NextResponse } from "next/server";
import { avisar } from "@/shared/alertas/avisar";
import { entorno } from "@/shared/config/env";
import { errorJson, ipCliente, leerCookie, leerCuerpo, mismoOrigen } from "@/shared/http/peticion";
import { enSegundoPlano } from "@/shared/http/segundoPlano";
import { CODIGO_MEDICION, SEGMENTO_URL } from "@/shared/config/paises";
import { urlSitio } from "@/shared/config/sitio";
import { conversionesActivas, enviarConversion } from "@/shared/medicion/conversiones";
import { senalBot, CAMPO_TRAMPA } from "@/shared/security/antibots";
import { consumir } from "@/shared/security/rateLimit";
import { verificarTurnstile } from "@/shared/security/turnstile";
import { SobreEnvio, type RespuestaExito } from "@/modules/inscripcion/api";
import { firmarPermiso } from "@/modules/inscripcion/consulta";
import { confirmarInscripcion } from "@/modules/inscripcion/correo/service";
import { marcarFinalizada } from "@/modules/inscripcion/seguimiento/repository";
import { completarBorrador } from "@/modules/inscripcion/borradores/completar";
import { registrar } from "@/modules/inscripcion/service";

export async function POST(req: Request): Promise<NextResponse> {
  if (!mismoOrigen(req)) return errorJson(403, "origen");

  const cuerpo = await leerCuerpo(req, SobreEnvio);
  if ("error" in cuerpo) return cuerpo.error;
  const sobre = cuerpo.datos;

  if (senalBot(sobre[CAMPO_TRAMPA], sobre.iniciadoEn)) return errorJson(400, "bot");

  const ip = ipCliente(req);
  try {
    const limite = await consumir("inscripcion", ip, entorno().RATE_LIMIT_INSCRIPCION);
    if (!limite.permitido) {
      const res = errorJson(429, "limite");
      res.headers.set("Retry-After", String(limite.reintentarEnSeg));
      return res;
    }

    const turnstile = await verificarTurnstile(sobre.turnstile, { ip, accion: "inscripcion", idempotencia: sobre.idempotencia });
    if (!turnstile.ok) {
      const alerta = turnstile.motivo === "config" ? "turnstile_config" : turnstile.motivo === "red" ? "turnstile_red" : null;
      if (alerta) enSegundoPlano("alerta", () => avisar(alerta));
      return errorJson(403, "verificacion");
    }

    const r = await registrar(sobre.pais, sobre.datos, {
      ip,
      userAgent: req.headers.get("user-agent") ?? "",
      origen: sobre.origen ?? {},
      idempotencia: sobre.idempotencia,
      pase: sobre.pase,
      sesion: sobre.sesion,
      formulario: sobre.formulario,
    });
    if (!r.ok) {
      if (r.error === "datos_invalidos") return errorJson(400, "datos_invalidos", { errores: r.errores, paso: r.paso });
      // País apagado o con su formulario caído: 503 solo para ese país; el navegador conserva lo escrito.
      if (r.error === "mantenimiento" || r.error === "no_disponible") {
        if (r.error === "no_disponible") enSegundoPlano("alerta", () => avisar("pais_no_disponible", sobre.pais));
        const res = errorJson(503, r.error);
        res.headers.set("Retry-After", "300");
        return res;
      }
      return errorJson(409, r.error, r.error === "duplicado" ? { permiso: firmarPermiso(sobre.pais, r.documento) } : {});
    }
    // Correo de confirmación: después de responder. Si es un reintento, no se duplica (registro único).
    enSegundoPlano("correo", () => confirmarInscripcion(r.id));
    // El borrador de inscripción (si había) queda completado: no recibe recordatorios.
    if (!r.yaExistia && typeof sobre.datos.correo === "string") {
      const { correo, nombres, apellidos } = sobre.datos as { correo: string; nombres?: string; apellidos?: string };
      enSegundoPlano("borradores", () => completarBorrador(sobre.pais, { correo, nombres, apellidos, idLocal: sobre.borrador }));
    }
    // Seguimiento propio: la sesión del formulario queda como finalizada (aunque el navegador no alcance a avisar).
    if (sobre.sesion) {
      const sesion = sobre.sesion;
      enSegundoPlano("seguimiento", () => marcarFinalizada(sesion));
    }
    // Conversión para Meta (API de conversiones): solo inscripciones nuevas, con consentimiento y con el mismo
    // event_id que el Pixel (la clave de idempotencia). Después de responder; nunca afecta la inscripción.
    // Consentimiento de la categoría «Publicidad» (o la forma anterior "aceptado", que era aceptar todas).
    const publicidad = sobre.consentimiento === "aceptado" || (typeof sobre.consentimiento === "object" && sobre.consentimiento.publicidad);
    if (!r.yaExistia && sobre.idempotencia && publicidad && conversionesActivas()) {
      const eventId = sobre.idempotencia;
      enSegundoPlano("meta", () =>
        enviarConversion({
          evento: "CompleteRegistration",
          eventId,
          url: `${urlSitio()}/inscripcion/${SEGMENTO_URL[sobre.pais]}`,
          ip,
          userAgent: req.headers.get("user-agent") ?? undefined,
          fbp: leerCookie(req, "_fbp"),
          fbc: leerCookie(req, "_fbc"),
          fbclid: sobre.origen?.fbclid,
          pais: CODIGO_MEDICION[sobre.pais],
          sede: r.sede,
        }),
      );
    }
    const cuerpoOk: RespuestaExito = { radicado: r.radicado, nombres: r.nombres, yaExistia: r.yaExistia };
    return NextResponse.json(cuerpoOk, { status: r.yaExistia ? 200 : 201, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[inscripcion] Error al registrar:", e instanceof Error ? e.message : e);
    enSegundoPlano("alerta", () => avisar("inscripcion_error", e instanceof Error ? e.name : "error"));
    return errorJson(500, "interno");
  }
}
