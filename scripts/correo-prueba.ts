// Envío REAL de una confirmación de prueba por Amazon SES (datos falsos, no toca MongoDB).
// Uso (las credenciales van en la línea de comandos, nunca en archivos):
//   PowerShell: $env:SES_REGION="us-east-1"; $env:SES_ACCESS_KEY_ID="..."; $env:SES_SECRET_ACCESS_KEY="...";
//               $env:CORREO_REMITENTE="Jóvenes creaTIvos <jovenescreativos@tocaunavida.org>";
//               $env:CORREO_RESPONDER_A="jovenescreativos@tocaunavida.org"; npm run correo:prueba -- destino@ejemplo.org [uy|col] [adulto]
// Si SES sigue en sandbox, el destino tiene que ser una dirección verificada en SES.
import { notificador } from "@/shared/notificaciones/notificador";
import { correoConfirmacion } from "@/modules/inscripcion/config/correo";

const [para, pais = "uy", quien] = process.argv.slice(2);
if (!para || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) {
  console.error("Uso: npm run correo:prueba -- destino@ejemplo.org [uy|col] [adulto]");
  process.exit(1);
}
const n = notificador();
if (!n.activo) {
  console.error("Faltan SES_REGION, SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY o CORREO_REMITENTE en el entorno.");
  process.exit(1);
}
const uy = pais === "uy";
const correo = correoConfirmacion({
  para,
  destinatario: quien === "adulto" ? "adulto" : "persona",
  trato: uy ? "vos" : "tu",
  etapa: uy ? "preinscripciones" : "inscripciones",
  pais: uy ? "Uruguay" : "Colombia",
  anio: "2027",
  radicado: uy ? "JC27-UY-PRUEBA01" : "JC27-COL-PRUEBA01",
  nombre: "Persona de Prueba",
  adulto: quien === "adulto" ? "Adulto de Prueba" : undefined,
});
const r = await n.enviar({ ...correo, asunto: `[PRUEBA] ${correo.asunto}` });
if (r.ok) console.log(`Enviado. MessageId de SES: ${r.messageId}`);
else {
  console.error(`No se envió: ${r.error}`);
  process.exit(1);
}
