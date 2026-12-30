// Lo que el panel necesita de quien lleva las firmas. `zapsign.ts` lo cumple con ZapSign; las pruebas, con uno simulado.
export type Firmante = { nombre: string; documento: string; ciudad: string; firmadoEn?: Date };
export type Lectura = {
  /** Lo que escribió el participante en la plantilla. */
  participante: Firmante;
  /** Quien firma por un menor de edad, tal como aparece en el contrato. null: el contrato no tiene acudiente. */
  acudiente: (Firmante & { correo: string }) | null;
  rechazado: boolean; motivo?: string;
  /** Ya no va a cambiar. */
  cerrado: boolean;
  /** Alguien llenó la plantilla. Los demás documentos de la cuenta no son de aquí. */
  lleno: boolean;
};
export type EnLista = { token: string; creadoEn: Date; estado: "abierto" | "firmado" | "rechazado"; borrado: boolean };
/** Los enlaces para firmar no se guardan: quien tiene uno puede firmar. */
export type Enlaces = { participante?: string; acudiente?: string };
export interface ServicioFirma {
  /** Por qué no se puede usar. null: está conectado. */
  impedimento(): string | null;
  /** Documentos creados desde un día. `paginas`: cuántas hay en total. */
  listar(desde: Date, pagina: number): Promise<{ documentos: EnLista[]; paginas: number }>;
  leer(token: string): Promise<{ lectura: Lectura; enlaces: Enlaces }>;
}
/** `ausente`: el documento ya no existe. `ilegible`: respondió algo que no se entiende. */
export class FalloFirma extends Error {
  constructor(mensaje: string, readonly tipo: "servicio" | "ausente" | "ilegible" = "servicio") { super(mensaje); }
}
