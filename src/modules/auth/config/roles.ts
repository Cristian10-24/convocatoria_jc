// Roles del panel y qué puede hacer cada uno. Es la única tabla de permisos: la lógica (permisos.ts) solo la consulta.
// Datos sensibles: poblaciones, ingresos y género. Administración y Dirección ven el detalle individual; los demás roles los
// ven agregados (F14 de PLAN.md, y decisión de la Fundación del 21 dic. 2026).
// Exportar datos y enviar correos es solo de administración (decisión de la Fundación, 21 dic. 2026): saca datos
// personales del sistema o escribe a los postulantes. Coordinación y consulta trabajan dentro del panel.

export const ROLES = ["admin", "direccion", "coordinador", "lector", "jurado"] as const;
export type Rol = (typeof ROLES)[number];

export const PERMISOS = [
  "ver_panel",
  "ver_inscritos",
  "ver_detalle_sensible",
  /** Descargar listas de inscritos o de incompletas (Excel o CSV). */
  "exportar",
  "gestionar_usuarios",
  /** Reenviar el correo de confirmación de una inscripción. */
  "reenviar_correos",
  /** Enviar recordatorios a inscripciones incompletas. */
  "enviar_recordatorios",
  /** Abrir, pausar, cerrar y programar el formulario de cada país. */
  "configurar_convocatoria",
  /** Decidir si un grupo de posibles duplicados es la misma persona. Verlos solo pide `ver_inscritos`. */
  "decidir_duplicados",
  /** Los archivos de la fase 2 (lista, accesos, resultados y respuestas), los correos con los accesos y ver una contraseña. */
  "gestionar_accesos",
  /** Criterios, simulación y cambios a mano de la fase 1. Confirmarla pide, además, ver los cuatro países. */
  "gestionar_fase1",
  /** Regla, simulación, revisión de respuestas y cambios a mano de la fase 2. Confirmarla pide, además, ver los cuatro países. */
  "gestionar_fase2",
  /** Corregir los datos de identidad y contacto de una inscripción. */
  "editar_inscritos",
  /** Escribir comentarios en la ficha de una persona. */
  "comentar",
  /** Plantillas, pruebas y envíos de los correos de cada fase. */
  "gestionar_correos",
  /** Asignar, mover y reemplazar en la agenda de entrevistas, con los países de cada quien. Verla solo pide `ver_inscritos`. */
  "organizar_entrevistas",
  /** Días, horas, paneles y preguntas de las entrevistas: valen para los cuatro países. */
  "configurar_entrevistas",
  /** Calificar en su propio panel de jurados. No da entrada al resto del panel. */
  "calificar_entrevistas",
  /** Fórmula, cupos, decisiones y confirmación de la selección final, con las ciudades de sus países. La fórmula general pide los cuatro. */
  "gestionar_final",
  /** Volver a abrir una ciudad confirmada, antes de enviar correos o contratos. */
  "reabrir_final",
  /** Pasar cupos y unir documentos de ZapSign, en las ciudades de sus países. Ver los contratos solo pide `ver_inscritos`. */
  "gestionar_contratos",
  /** Las plantillas de ZapSign. */
  "configurar_contratos",
] as const;
export type Permiso = (typeof PERMISOS)[number];

export const PERMISOS_POR_ROL: Record<Rol, readonly Permiso[]> = {
  admin: ["ver_panel", "ver_inscritos", "ver_detalle_sensible", "exportar", "gestionar_usuarios", "reenviar_correos", "enviar_recordatorios", "configurar_convocatoria", "decidir_duplicados", "gestionar_accesos", "gestionar_fase1", "gestionar_fase2", "editar_inscritos", "comentar", "gestionar_correos", "organizar_entrevistas", "configurar_entrevistas", "gestionar_final", "reabrir_final", "gestionar_contratos", "configurar_contratos"],
  direccion: ["ver_panel", "ver_inscritos", "ver_detalle_sensible", "gestionar_fase1", "gestionar_fase2", "comentar", "organizar_entrevistas", "configurar_entrevistas", "gestionar_final", "reabrir_final", "gestionar_contratos"],
  coordinador: ["ver_panel", "ver_inscritos", "gestionar_fase1", "gestionar_fase2", "comentar", "organizar_entrevistas", "gestionar_final", "gestionar_contratos"],
  lector: ["ver_panel", "ver_inscritos", "comentar"],
  jurado: ["calificar_entrevistas"],
};

/**
 * Alcance por país. "todos": ve los 4 países. "asignados": solo los de su lista; con la lista vacía no ve nada
 * (falla cerrado), nunca "todos".
 */
export const ALCANCE_POR_ROL: Record<Rol, "todos" | "asignados"> = {
  admin: "todos",
  direccion: "todos",
  coordinador: "asignados",
  // Decisión de la fase 0 (diseño AdminUsuarios): Consulta también ve solo sus países.
  lector: "asignados",
  // Sin países: solo ve los grupos de su panel.
  jurado: "asignados",
};

/** Roles que necesitan al menos un país asignado. */
export const ROLES_CON_PAISES: readonly Rol[] = ["coordinador", "lector"];
/** Los países de una cuenta, para mostrarlos. */
export const textoPaises = (rol: Rol, nombres: readonly string[]): string => (rol === "jurado" ? "Solo su panel" : conPaises(rol) ? nombres.join(", ") || "Ninguno" : "Todos");
export const conPaises = (rol: Rol): boolean => ROLES_CON_PAISES.includes(rol);

export const NOMBRE_ROL: Record<Rol, string> = {
  admin: "Administración",
  direccion: "Dirección",
  coordinador: "Coordinación de país",
  lector: "Consulta",
  jurado: "Jurado",
};
