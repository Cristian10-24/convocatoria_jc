// Los correos de cada fase: a quién va cada uno, su texto inicial y qué datos se llenan solos. Funciones puras: las usan el
// servidor, el panel (qué avisar mientras se escribe) y la vista previa.
// Los textos iniciales son genéricos y de «tú» en los cuatro países (Fundación, 22 dic. 2026): se cambian en el panel.
import { fechaHora } from "@/shared/config/calendario";
import { diaCorto, FASE_1, FASE_2, type Fase } from "@/shared/config/fases";

/** si: pasan. acu: acudientes de menores que pasan. no: no pasan. rec: les falta algo. una: en los contratos, solo les falta la firma del acudiente. */
export const GRUPOS = ["si", "acu", "no", "rec", "una"] as const;
export type Grupo = (typeof GRUPOS)[number];
export const NOMBRE_GRUPO: Record<Grupo, string> = { si: "Pasan", acu: "Acudientes", no: "No pasan", rec: "Recordatorio", una: "Falta el acudiente" };
const DETALLE_GRUPO: Record<Grupo, string> = {
  si: "Personas que pasan", acu: "Acudientes de menores de edad que pasan", no: "Personas que no pasan", rec: "Personas a quienes les falta algo", una: "Menores a quienes solo les falta la firma del acudiente",
};
/** En los contratos los grupos dependen de las firmas. */
const EN_CONTRATOS: Record<string, readonly [nombre: string, detalle: string]> = {
  "f5-si": ["Enlace del contrato", "Personas con cupo que no han empezado"], "f5-rec": ["Sin firmar", "Personas que no han firmado"], "f5-una": ["Falta el acudiente", DETALLE_GRUPO.una], "f5-acu": ["Acudientes sin firmar", "Acudientes que no han firmado"],
};
/** Fase y grupo: «f2-no». */
export type Clave = `${string}-${Grupo}`;
export const CLAVE = /^[a-z0-9]{1,12}-(si|acu|no|rec|una)$/;
export const partes = (clave: Clave): { fase: string; grupo: Grupo } => { const [fase, grupo] = clave.split("-") as [string, Grupo]; return { fase, grupo }; };
export const nombreGrupo = (clave: Clave): string => EN_CONTRATOS[clave]?.[0] ?? NOMBRE_GRUPO[partes(clave).grupo];
export const detalleGrupo = (clave: Clave): string => EN_CONTRATOS[clave]?.[1] ?? DETALLE_GRUPO[partes(clave).grupo];
/** El que lleva usuario, contraseña y enlace de la prueba: lo envía la selección, con su propio registro. */
export const ACCESO: Clave = "f1-si";
export const INCOMPLETAS: Clave = "f1-rec";
/** El día, la hora y la videollamada de cada entrevista. Si la cita cambia, se le vuelve a enviar. */
export const CITA: Clave = "f3-rec";

/** Quien llega a los contratos ya tiene su cupo: ahí nadie «no pasa». */
export const gruposDe = (f: Pick<Fase, "tipo">): Grupo[] => (f.tipo === "contrato" ? ["si", "rec", "una", "acu"] : ["si", "acu", "no", "rec"]);
export const clavesDe = (f: Pick<Fase, "id" | "tipo">): Clave[] => gruposDe(f).map((g): Clave => `${f.id}-${g}`);
/** "Fase 1: filtro y puntaje" → "Fase 1" */
export const faseCorta = (f: Pick<Fase, "nombre">): string => f.nombre.split(":")[0]!.trim();
export const nombreClave = (f: Pick<Fase, "id" | "nombre">, g: Grupo): string => `${faseCorta(f)}, ${nombreGrupo(`${f.id}-${g}`).toLowerCase()}`;

// ---------- Datos que se llenan solos ----------

export const CAMPOS = ["acudiente", "nombre", "ciudad", "fecha límite", "cita", "usuario", "contraseña"] as const;
export type Campo = (typeof CAMPOS)[number];
export const camposDe = (clave: Clave): Campo[] =>
  CAMPOS.filter((c) => (c === "acudiente" ? partes(clave).grupo === "acu" : c === "usuario" || c === "contraseña" ? clave === ACCESO : c === "cita" ? clave === CITA : true));
/** Los que abren una página de la persona. A su acudiente nunca se le manda un enlace de ella, salvo el de su contrato. */
const CON_BOTON = new Set(["f1-si", "f1-rec", "f2-rec", "f3-rec", "f4-rec", "f5-si", "f5-acu", "f5-rec"]);
export const llevaBoton = (clave: Clave): boolean => CON_BOTON.has(clave);

export type Texto = { asunto: string; cuerpo: string; boton: string };
export const MAX = { asunto: 150, cuerpo: 5000, boton: 40 } as const;
export type ErrorTexto = { campo: keyof Texto; mensaje: string };

export function errorTexto(clave: Clave, t: Texto): ErrorTexto | null {
  const no = (campo: keyof Texto, mensaje: string): ErrorTexto => ({ campo, mensaje });
  if (!t.asunto.trim()) return no("asunto", "Escribe el asunto.");
  if (t.asunto.length > MAX.asunto) return no("asunto", `Escribe máximo ${MAX.asunto} letras.`);
  if (!t.cuerpo.trim()) return no("cuerpo", "Escribe el mensaje.");
  if (t.cuerpo.length > MAX.cuerpo) return no("cuerpo", "El mensaje es demasiado largo.");
  if (llevaBoton(clave) && !t.boton.trim()) return no("boton", "Escribe el texto del botón: es la única forma de abrir la página.");
  if (t.boton.length > MAX.boton) return no("boton", `Escribe máximo ${MAX.boton} letras.`);
  const sirven: readonly string[] = camposDe(clave);
  for (const campo of ["asunto", "cuerpo"] as const) {
    const mal = [...t[campo].matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!).find((c) => !sirven.includes(c));
    if (mal !== undefined) return no(campo, `{${mal}} no es un dato de este correo. Bórralo o usa uno de los botones de abajo.`);
    if (/[{}]/.test(t[campo].replace(/\{[^{}]*\}/g, ""))) return no(campo, "Hay una llave { o } suelta. Bórrala o usa uno de los botones de abajo.");
  }
  if (/[{}]/.test(t.boton)) return no("boton", "El botón no lleva datos entre llaves.");
  if (clave === ACCESO) {
    if (/\{(usuario|contraseña)\}/.test(t.asunto)) return no("asunto", "El usuario y la contraseña no van en el asunto: se ve sin abrir el correo.");
    const falta = (["usuario", "contraseña"] as const).find((c) => !t.cuerpo.includes(`{${c}}`));
    if (falta) return no("cuerpo", `Falta {${falta}}. Es la única forma en que la persona lo recibe.`);
  }
  if (clave === CITA && !t.cuerpo.includes("{cita}")) return no("cuerpo", "Falta {cita}: es el día y la hora de su entrevista.");
  return null;
}

/** Una frase que contradice al grupo: decirle que pasó a quien no pasa, o al revés. */
export function fraseRara(clave: Clave, t: Texto): string | null {
  const { grupo } = partes(clave), texto = `${t.asunto} ${t.cuerpo}`.toLowerCase();
  if (grupo === "rec" || grupo === "una") return null;
  // «No tienes un cupo» sí es lo que se le dice a quien no pasa.
  if (grupo === "no") return /pasaste a la|tienes un cupo/.exec(texto.replace(/\bno (?:pasaste a la|tienes un cupo)/g, ""))?.[0] ?? null;
  return /no pas(?:as|aste|ó)\b|no fuiste seleccionad[oa]/.exec(texto)?.[0] ?? null;
}
export const usaCampo = (t: Texto, c: Campo): boolean => `${t.asunto} ${t.cuerpo}`.includes(`{${c}}`);

/** Cuándo vence lo que pide el correo. Al que pasa le importa el fin de la fase que sigue; al recordatorio, el de la suya.
 *  null: falta esa fecha en «Fases». La de las inscripciones sin terminar depende del país: la pone quien arma la lista. */
export function fechaLimite(clave: Clave, fases: readonly Fase[]): string | null {
  const { fase, grupo } = partes(clave), activas = fases.filter((f) => f.activa), i = activas.findIndex((f) => f.id === fase), esta = activas[i];
  if (!esta) return null;
  // De la fase 1 se pasa siempre a la 2: el correo habla de su prueba.
  const sigue = fase === FASE_1 ? activas.find((f) => f.id === FASE_2) : activas[i + 1];
  const fin = (grupo === "rec" || esta.tipo === "contrato" ? esta : sigue)?.fin;
  if (!fin) return null;
  return clave === "f1-si" || clave === "f1-acu" || clave === "f2-rec" ? fechaHora(`${fin}T23:59`) : diaCorto(fin);
}

// ---------- Textos iniciales ----------

const HOLA = "Hola, {nombre}:", HOLA_ACU = "Hola, {acudiente}:", NADA = "No tienes que hacer nada por ahora.";
const TERMINA = "Con este resultado termina tu participación en la convocatoria 2027.", CRITERIO = "Esta decisión responde solo a los criterios de este proceso. No mide lo que sabes ni lo que puedes lograr.", LO_MEJOR = "Te deseamos lo mejor en lo que sigue.";
const HASTA = "Tienes hasta el {fecha límite} (hora de Colombia).";
const de = (asunto: string, cuerpo: string[], boton = ""): Texto => ({ asunto, cuerpo: cuerpo.join("\n\n"), boton });

const INICIALES: Record<string, Texto> = {
  "f1-si": de("Pasaste a la fase 2: haz tu prueba", [
    HOLA, "Pasaste a la fase 2. Ahora te faltan dos tareas: una prueba de 10 minutos y dos preguntas cortas.", HASTA, "La prueba se hace de una sola vez. Busca un lugar tranquilo, con buena conexión.",
    "Usuario: {usuario}\nContraseña: {contraseña}", "Estos datos son solo tuyos: no los compartas ni reenvíes este correo.",
  ], "Abrir la prueba"),
  "f1-acu": de("{nombre} pasó a la fase 2 de Jóvenes creaTIvos", [
    HOLA_ACU, "Te escribimos porque {nombre} te registró como su acudiente en la convocatoria Jóvenes creaTIvos 2027.",
    "{nombre} pasó a la fase 2: una prueba de 10 minutos y dos preguntas cortas. Tiene hasta el {fecha límite} (hora de Colombia) y las instrucciones llegan a su propio correo.", NADA,
  ]),
  "f1-no": de("Resultado de tu inscripción en Jóvenes creaTIvos 2027", [HOLA, "Gracias por inscribirte y por el tiempo que le dedicaste.", `Revisamos tu inscripción y no pasas a la fase 2. ${TERMINA}`, CRITERIO, LO_MEJOR]),
  "f1-rec": de("Te falta poco para terminar tu inscripción", [HOLA, "Empezaste tu inscripción en Jóvenes creaTIvos 2027 y todavía no la envías.", "Tu avance está guardado. Tienes hasta el {fecha límite} (hora de Colombia) para terminarla."], "Terminar mi inscripción"),
  "f2-si": de("Pasaste a la fase 3: tu entrevista", [
    HOLA, "Pasaste a la fase 3. Lo que sigue es una entrevista en línea de 20 minutos.", "Te enviaremos otro correo con el día, la hora y el enlace. Las entrevistas terminan el {fecha límite}.", "Revisa tu correo todos los días, también la carpeta de no deseados.",
  ]),
  "f2-acu": de("{nombre} pasó a la fase 3 de Jóvenes creaTIvos", [HOLA_ACU, "{nombre} pasó a la fase 3 de Jóvenes creaTIvos 2027: una entrevista en línea de 20 minutos con el equipo del programa.", "Le enviaremos el día, la hora y el enlace a su correo. Las entrevistas terminan el {fecha límite}.", NADA]),
  "f2-no": de("Resultado de la fase 2 de Jóvenes creaTIvos 2027", [HOLA, "Gracias por participar en la fase 2 y por el tiempo que le dedicaste.", `Revisamos los resultados y no pasas a la fase 3. ${TERMINA}`, CRITERIO, LO_MEJOR]),
  "f2-rec": de("Te falta una parte de la fase 2", [HOLA, "Todavía te falta una parte de la fase 2. En tu página puedes ver si es la prueba, las dos preguntas o ambas.", HASTA], "Ver lo que me falta"),
  "f3-si": de("Pasaste la entrevista de Jóvenes creaTIvos 2027", [HOLA, "Pasaste la entrevista. Ahora el equipo hace la selección final, según los cupos de cada ciudad.", "Pasar la entrevista todavía no significa tener un cupo. Te escribiremos con el resultado a más tardar el {fecha límite}."]),
  "f3-acu": de("{nombre} pasó la entrevista de Jóvenes creaTIvos", [HOLA_ACU, "{nombre} pasó la entrevista. Ahora el equipo hace la selección final, según los cupos de cada ciudad.", "Todavía no significa que tenga un cupo. Le escribiremos con el resultado a más tardar el {fecha límite}.", NADA]),
  "f3-no": de("Resultado de tu entrevista en Jóvenes creaTIvos 2027", [HOLA, "Gracias por presentarte a la entrevista y por contarnos sobre ti.", `Revisamos los resultados y no pasas a la selección final. ${TERMINA}`, LO_MEJOR]),
  "f3-rec": de("Tu entrevista: día, hora y enlace", [HOLA, "Tu entrevista con el equipo de Jóvenes creaTIvos es el {cita}.", "Es en línea, dura unos 20 minutos y participan otras personas de la convocatoria. Entra 5 minutos antes con el botón de este correo, desde un lugar tranquilo y con buena conexión.", "Si recibes otro correo con una hora distinta, vale el más reciente."], "Entrar a la entrevista"),
  "f4-si": de("Tienes un cupo en Jóvenes creaTIvos 2027", [HOLA, "Tienes un cupo en Jóvenes creaTIvos 2027, en {ciudad}.", "Para conservarlo falta firmar el contrato. Te llegará en otro correo y podrás firmarlo hasta el {fecha límite}."]),
  "f4-acu": de("{nombre} tiene un cupo en Jóvenes creaTIvos 2027", [HOLA_ACU, "{nombre} tiene un cupo en Jóvenes creaTIvos 2027, en {ciudad}.", "Como es menor de edad, el contrato lo firman los dos. El enlace llegará en otro correo y podrán firmarlo hasta el {fecha límite}."]),
  "f4-no": de("Resultado final de Jóvenes creaTIvos 2027", [HOLA, "Gracias por llegar hasta la última parte del proceso.", "Los cupos de {ciudad} ya se asignaron y no tienes un cupo en 2027. Con este resultado termina tu participación en esta convocatoria.", LO_MEJOR]),
  "f4-rec": de("Confirma tus datos para el contrato", [HOLA, "Para preparar tu contrato falta confirmar algunos datos. Tienes hasta el {fecha límite}."], "Confirmar mis datos"),
  "f5-si": de("Tu contrato está listo para firmar", [HOLA, "Tu contrato de Jóvenes creaTIvos 2027 está listo. Abre el enlace, llena tus datos y léelo completo antes de firmarlo.", "Si eres menor de edad, llena también los datos de tu acudiente. El contrato vale cuando firman los dos.", "Tienes hasta el {fecha límite}."], "Leer y firmar"),
  "f5-una": de("Falta la firma de tu acudiente", [HOLA, "Ya tenemos tu firma en el contrato. Falta la de tu acudiente, la persona que escribiste en el documento.", "Pídele que firme antes del {fecha límite}. El contrato vale cuando están las dos firmas."]),
  "f5-acu": de("Falta tu firma en el contrato de {nombre}", [HOLA_ACU, "{nombre} ya firmó su contrato de Jóvenes creaTIvos 2027 y te puso como su acudiente. Como es menor de edad, falta tu firma.", "Léelo completo antes de firmarlo. Tienes hasta el {fecha límite}."], "Leer y firmar"),
  "f5-rec": de("Falta tu firma", [HOLA, "Tu contrato sigue sin firmar. Tienes hasta el {fecha límite}. Si no lo firmas antes, tu cupo pasa a la lista de espera."], "Leer y firmar"),
};
/** El texto con el que empieza cada correo. Para una fase agregada en «Fases», uno básico con su nombre. */
export function textoInicial(f: Pick<Fase, "id" | "nombre">, g: Grupo): Texto {
  const n = faseCorta(f);
  return INICIALES[`${f.id}-${g}`] ?? {
    si: de(`Pasaste: ${n}`, [HOLA, `Pasaste «${n}» de Jóvenes creaTIvos 2027.`, "Te escribiremos con lo que sigue. Revisa tu correo todos los días, también la carpeta de no deseados."]),
    acu: de(`{nombre} pasó: ${n}`, [HOLA_ACU, `{nombre} pasó «${n}» de Jóvenes creaTIvos 2027.`, NADA]),
    no: de(`Resultado: ${n}`, [HOLA, "Gracias por participar y por el tiempo que le dedicaste.", `Revisamos los resultados y no continúas después de «${n}». ${TERMINA}`, LO_MEJOR]),
    una: de(`Falta la firma de tu acudiente: ${n}`, [HOLA, `Falta la firma de tu acudiente en «${n}» de Jóvenes creaTIvos 2027.`]),
    rec: de(`Te falta algo: ${n}`, [HOLA, `Todavía te falta algo en «${n}» de Jóvenes creaTIvos 2027.`]),
  }[g];
}
