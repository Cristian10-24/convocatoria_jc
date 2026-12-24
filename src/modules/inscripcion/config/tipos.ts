// Tipos de la configuración del formulario. La configuración es SOLO datos (sin funciones), para que se pueda
// importar igual en el navegador y en el servidor, y para cambiar textos u opciones sin tocar la lógica.
import type { CodigoTelefono, PaisSlug } from "@/shared/config/paises";

export type Trato = "tu" | "vos";

/** Texto que cambia según el trato: { tu: "Escribe", vos: "Escribí" }. Un string simple vale para los dos. */
export type TextoTrato = string | { tu: string; vos: string };

export type Opcion = { id: string; etiqueta: TextoTrato };

/**
 * Formato del número de identificación. Siempre se guarda como texto (no se pierden los ceros a la izquierda).
 * - numerico: solo dígitos, sin puntos, guiones ni letras (cédulas, DNI).
 * - alfanumerico: letras y números, sin espacios ni símbolos; se guarda en mayúsculas (pasaporte, "Otro").
 * - cedula_pa: cédula panameña, con sus guiones y prefijos (8-123-4567, PE-1-234, E-8-12345); se guarda en mayúsculas.
 */
export type ReglaDocumento = { formato: "numerico" | "alfanumerico" | "cedula_pa"; min: number; max: number };

export type TipoDocumento = { id: string; etiqueta: string; regla: ReglaDocumento; ayuda?: string; /** pide escribir cuál */ conTexto?: boolean;
  /** Tipos con el mismo valor comparten numeración: el mismo número en dos de ellos es la misma persona. */ numeracion?: string };

/**
 * Sede de encuentros presenciales y sus ciudades.
 * - Ubicación "lista" (Uruguay): `ciudades[0]` es la ciudad sede; las demás son las cercanas que asisten a ella.
 * - Ubicación "libre" (los demás): `ciudades` son solo las cercanas (la ciudad sede es la sede misma).
 * Las cercanas se muestran en el paso Ciudad, debajo de las sedes. `sede`: si la opción es parte de otra sede, su id.
 */
export type Sede = { id: string; nombre: string; ciudades: string[]; sede?: string };

export type ConfigPaisInscripcion = {
  pais: PaisSlug;
  /** false = el formulario muestra "Inscripciones muy pronto" aunque CONVOCATORIA_CONFIG lo abra. */
  habilitado: boolean;
  trato: Trato;
  telefono: CodigoTelefono;
  /** Si hay una sola, se asigna sola y no se pregunta. */
  sedes: Sede[];
  /** Solo si se cambiaron las ciudades en el panel (ciudades/modelo.ts). Sedes que ya no se ofrecen, para leer lo guardado. */
  sedesInactivas?: { id: string; nombre: string }[];
  /** Ciudades que ya no se ofrecen: quien las había elegido puede terminar con ellas. */
  ciudadesAnteriores?: { ciudad: string; sede: string; esSede: boolean }[];
  tiposDocumento: TipoDocumento[];
  /** Grados que se pueden cursar + la opción de "ya terminé" (id "egresado"). */
  grados: Opcion[];
  /** Cómo se llama el colegio en el país (Liceo, Colegio...). */
  institucion: string;
  /** Escala de la nota promedio: la que usan los colegios del país. */
  escalaNotas: { min: number; max: number };
  edad: { minima: number; alertaMayorDe: number; mayoriaDeEdad: number };
  /** Años máximos desde que terminó la secundaria (requisito de la convocatoria). */
  maxAniosEgreso: number;
  /** Etiqueta del país en el formulario ("Uruguay"). */
  nombre: string;
  /** Datos de configuración aún sin confirmar con el equipo del país. */
  pendienteDeConfirmar?: string;
};

/** "cierre" es el último paso con preguntas (cómo se enteró...). El resumen y la autorización los arma el formulario. */
export type IdPaso = "ubicacion" | "personales" | "acudiente" | "estudios" | "perfil" | "sociodemograficos" | "cierre";

/** Listas de opciones que cambian de un país a otro. */
export type OpcionesPais = {
  computadora: Opcion[]; ocupacion: Opcion[]; genero: Opcion[]; poblaciones: Opcion[]; ingresos: Opcion[]; tallas: Opcion[]; canales: Opcion[];
};

export type ReglasPais = {
  /**
   * Cómo están escritas las ciudades de cada sede en `config.sedes` (ver el tipo Sede): "lista" (Uruguay) incluye la
   * ciudad sede como primera ciudad; "libre", no (la ciudad sede es el nombre de la sede). En los dos casos la
   * persona solo elige su ciudad y la sede se deduce.
   */
  ubicacion: "lista" | "libre";
  /** true: la población es una sola respuesta (se guarda igual como lista de un elemento). */
  poblacionUnica: boolean;
  /** "¿Fuiste seleccionado o beneficiario?" se pregunta siempre (true) o solo a quien ya aplicó antes (false). */
  seleccionadoSiempre: boolean;
  tallaObligatoria: boolean;
};

export type ClaveConsentimiento = "privacidad" | "datos" | "acudiente";

/** Consentimiento del paso de autorización. Se guarda la clave con la respuesta, la versión y la fecha. */
export type TextoConsentimiento = { clave: ClaveConsentimiento; version: string; texto: string };

export type LegalPais = {
  provisional: boolean;
  /** Ley de protección de datos del país y autoridad ante la que se reclama. */
  ley: string;
  autoridad: string;
  /** Versiones del formato anterior (una sola casilla): se siguen guardando para los envíos que lleguen así. */
  versionAnterior: string;
  versionAcudienteAnterior: string;
  titulo: string;
  parrafos: string[];
  consentimientos: TextoConsentimiento[];
};

/** Cuándo se muestra una pregunta. Las de siempre traen la suya en schema.ts (`camposVisibles`). */
export type Condicion = "siempre" | "menor" | { campo: string; opcion: string };

export type TipoExtra = "texto" | "numero" | "fecha" | "una" | "varias";
/** Pregunta que no existe en el código: se creó en el panel. La respuesta se guarda en `extra`. */
export type PreguntaExtra = { tipo: TipoExtra; etiqueta: TextoTrato; ayuda?: TextoTrato; opciones?: Opcion[]; limites?: { min: number; max: number }; /** Va en los datos sociodemográficos. */ sensible?: boolean };

/** Paso con sus campos. Los ids de campo son los de PREGUNTAS (config/preguntas.ts). */
export type PasoDef = { id: IdPaso; titulo: TextoTrato; corto: TextoTrato; descripcion?: TextoTrato; campos: string[] };

/**
 * Definición completa del formulario de un país: es lo ÚNICO que cambia de un país a otro. El formulario la dibuja y
 * el validador la aplica; ninguno de los dos conoce países. Son solo datos (pasan del servidor al navegador).
 */
export type DefinicionPais = {
  pais: PaisSlug;
  config: ConfigPaisInscripcion;
  pasos: PasoDef[];
  opciones: OpcionesPais;
  reglas: ReglasPais;
  /** Etiqueta o ayuda propias del país para una pregunta (el resto sale de config/preguntas.ts). */
  etiquetas?: Record<string, { etiqueta?: TextoTrato; ayuda?: TextoTrato }>;
  legal: LegalPais;
  /** Lo publicado desde «Formulario» del panel (formulario/aplicar.ts). Sin nada publicado, estos campos no existen. */
  version?: number;
  /** Opciones cambiadas en el panel: ganan a las de `opciones` y a las comunes. */
  listas?: Record<string, Opcion[]>;
  /** Opciones que ya no se ofrecen. Quien las eligió antes conserva su respuesta. */
  retiradas?: Record<string, Opcion[]>;
  obligatoria?: Record<string, boolean>;
  condiciones?: Record<string, Condicion>;
  /** Preguntas agregadas en el panel, por id. Su lugar está en `pasos`. */
  extras?: Record<string, PreguntaExtra>;
  /** Paso 1 con bienvenida, foto y ciudades destacadas (solo presentación: no cambia datos ni validaciones). */
  inicio?: InicioPais;
};

/** Texto con partes en negrita: ["Postulate a ", { b: "Jóvenes creaTIvos" }, "..."]. */
export type TextoRico = Array<string | { b: string }>;

/** Textos del paso 1 rediseñado. Sin este bloque, el paso Ciudad se ve como en los demás países. */
export type InicioPais = {
  becas: string;
  /** Ciudades que se muestran como opciones grandes, en este orden. Deben estar en `config.sedes`. */
  principales: string[];
  titulo: string;
  descripcion: TextoRico;
  beneficios: Array<{ icono: "birrete" | "codigo" | "personas"; texto: string }>;
  foto: { movil: string; escritorio: string; alt: string };
  invitacion: { titulo: string; texto: TextoRico };
  pregunta: string;
  ayuda: string;
  otraCiudad: string;
  buscar: string;
  /** {q} es lo que escribió en el buscador. */
  sinResultados: TextoRico;
  noListada: string;
  manual: { etiqueta: string; placeholder: string };
  errores: { ciudad: string; manual: string };
  boton: string;
  confianza: [string, string];
  sobrePrograma: string;
  pie: { fundacion: string; enlace: string; privacidad: string };
};
