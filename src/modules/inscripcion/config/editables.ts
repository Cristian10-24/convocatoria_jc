// Datos de una inscripción que Administración puede corregir desde la ficha. Las respuestas del formulario no están aquí:
// deciden quién pasa y son lo que la persona contestó.
export const EDITABLES_PERSONA = ["nombres", "apellidos", "documento", "correo", "whatsapp", "telefonoAlterno", "direccion"] as const;
export const EDITABLES_ACUDIENTE = ["acudienteNombres", "acudienteApellidos", "acudienteRelacion", "acudienteRelacionOtra", "acudienteTelefono", "acudienteCorreo"] as const;
export const EDITABLES = [...EDITABLES_PERSONA, ...EDITABLES_ACUDIENTE] as const;
export type CampoEditable = (typeof EDITABLES)[number];
export type DatosEditables = Partial<Record<CampoEditable, string>>;

export const NOMBRE_EDITABLE: Record<CampoEditable, string> = {
  nombres: "Nombres", apellidos: "Apellidos", documento: "Documento", correo: "Correo", whatsapp: "WhatsApp", telefonoAlterno: "Número alterno", direccion: "Dirección",
  acudienteNombres: "Nombres del acudiente", acudienteApellidos: "Apellidos del acudiente", acudienteRelacion: "Relación con la persona", acudienteRelacionOtra: "¿Cuál relación?",
  acudienteTelefono: "WhatsApp del acudiente", acudienteCorreo: "Correo del acudiente",
};
