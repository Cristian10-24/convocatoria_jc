// Textos del segundo paso al entrar.
export const TEXTOS_SEGUNDO = {
  titulo: "Activa el segundo paso",
  subtitulo: "Además de la contraseña, el panel te pedirá un código de tu celular. Así nadie entra solo con tu contraseña.",
  obligatorio: "Administración pidió el segundo paso a todo el equipo. Actívalo para seguir.",
  claveActual: "Tu contraseña",
  continuar: "Continuar",
  tituloEscanear: "Escanea este código",
  subtituloEscanear: "Abre en tu celular una app de autenticación, como Google Authenticator o Microsoft Authenticator, y agrega una cuenta.",
  altQr: "Código QR para la app de autenticación",
  sinCamara: "¿No puedes escanearlo? Escribe esta clave en la app:",
  codigoApp: "Código de 6 cifras que muestra la app",
  activar: "Activar",
  tituloCodigos: "Guarda tus códigos de recuperación",
  subtituloCodigos: "Si pierdes el celular, cada uno te deja entrar una vez. Guárdalos fuera del celular: no se vuelven a mostrar.",
  copiar: "Copiar",
  copiados: "Copiados",
  descargar: "Descargar",
  guardados: "Ya los guardé",
  entrar: "Ir al panel",
  // Ingreso
  tituloCodigo: "Escribe tu código",
  subtituloCodigo: "Abre tu app de autenticación y escribe las 6 cifras de Jóvenes creaTIvos.",
  tituloRecuperacion: "Usa un código de recuperación",
  subtituloRecuperacion: "Es uno de los que guardaste al activar el segundo paso. Sirve una sola vez.",
  codigo: "Código",
  codigoRecuperacion: "Código de recuperación",
  usarRecuperacion: "No tengo mi celular",
  usarApp: "Usar la app",
  sinNada: "Si tampoco tienes tus códigos, pide a Administración que quite tu segundo paso.",
  volver: "Volver a ingresar",
  revisando: "Revisando…",
  // Errores
  errCodigo: "El código no es correcto o ya se usó. Espera a que la app muestre uno nuevo.",
  errRecuperacion: "Ese código no existe o ya se usó.",
  errClave: "La contraseña no es correcta.",
  errLimite: "Demasiados intentos. Prueba otra vez en {min} minutos.",
  errVencido: "Pasó mucho tiempo. Empieza otra vez.",
  errGeneral: "No se pudo completar. Intenta otra vez.",
  errConflicto: "Tu segundo paso cambió mientras tanto. Recarga la página.",
} as const;

/** El texto de un error del servidor. */
export function textoErrorSegundo(r: { error?: string; reintentarEnSeg?: number }): string {
  const T = TEXTOS_SEGUNDO;
  if (r.error === "limite") return T.errLimite.replace("{min}", String(Math.max(1, Math.ceil((r.reintentarEnSeg ?? 60) / 60))));
  return r.error === "codigo" ? T.errCodigo : r.error === "clave" ? T.errClave : r.error === "enlace" ? T.errVencido : r.error === "conflicto" ? T.errConflicto : T.errGeneral;
}
