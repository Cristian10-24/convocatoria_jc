// Envío REAL de una confirmación de prueba por Amazon SES (datos falsos, no toca MongoDB).
// Uso (las credenciales van en la línea de comandos, nunca en archivos):
//   PowerShell: $env:SES_REGION="us-east-1"; $env:SES_ACCESS_KEY_ID="..."; $env:SES_SECRET_ACCESS_KEY="...";
//               $env:CORREO_REMITENTE="Jóvenes creaTIvos <jovenescreativos@tocaunavida.org>";
//               $env:CORREO_RESPONDER_A="jovenescreativos@tocaunavida.org"; npm run correo:prueba -- destino@ejemplo.org [uy|col] [adulto]
// Si SES sigue en sandbox, el destino tiene que ser una dirección verificada en SES.
// Sin await en el nivel superior: tsx compila a CommonJS y no lo admite (ERR_REQUIRE_ASYNC_MODULE).
import { notificador, resumirError } from "@/shared/notificaciones/notificador";
import { correoConfirmacion } from "@/modules/inscripcion/config/correo";

const USO = "Uso: npm run correo:prueba -- destino@ejemplo.org [uy|col] [adulto]";

async function main(): Promise<number> {
  const [para, pais = "uy", quien] = process.argv.slice(2);
  if (!para || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para) || !["uy", "col"].includes(pais)) {
    console.error(USO);
    return 1;
  }
  const n = notificador();
  if (!n.activo) {
    console.error("No se envió: faltan SES_REGION, SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY o CORREO_REMITENTE en el entorno.");
    return 1;
  }
  const uy = pais === "uy";
  const correo = correoConfirmacion({
    para,
    destinatario: quien === "adulto" ? "adulto" : "persona",
    trato: uy ? "vos" : "tu",
    etapa: uy ? "preinscripciones" : "inscripciones",
    paisSlug: uy ? "uy" : "col",
    pais: uy ? "Uruguay" : "Colombia",
    anio: "2027",
    radicado: uy ? "JC27-UY-PRUEBA01" : "JC27-COL-PRUEBA01",
    nombre: "Persona de Prueba",
    adulto: quien === "adulto" ? "Adulto de Prueba" : undefined,
  });
  // enviar() nunca lanza: devuelve el error de SES ya resumido (sin claves ni dirección).
  const r = await n.enviar({ ...correo, asunto: `[PRUEBA] ${correo.asunto}` });
  if (r.ok) {
    console.log(`Enviado · MessageId: ${r.messageId}`);
    return 0;
  }
  console.error(`No se envió · ${r.error}`);
  return 1;
}

main()
  .then((codigo) => {
    process.exitCode = codigo;
  })
  .catch((e: unknown) => {
    console.error(`No se envió · ${resumirError(e)}`);
    process.exitCode = 1;
  });
