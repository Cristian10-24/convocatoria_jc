// Validador de la inscripción: el MISMO código valida en el navegador (paso a paso) y en el servidor (todo junto).
// No conoce países: recibe la definición del país (paises/<pais>.ts) y la aplica. No importa ninguna definición,
// así que el servidor carga solo la del país que llega y un país con problemas no afecta a los demás.
// 1) `Entrada` (zod) fija la forma: textos acotados, listas acotadas, booleanos; descarta claves desconocidas.
// 2) `revisar()` aplica las reglas de cada campo visible (qué se pregunta a quién) y normaliza.
// 3) `esquemaInscripcion()` une las dos cosas en un esquema zod que devuelve los datos listos para guardar.
import { z } from "zod";
import { TELEFONOS } from "@/shared/config/paises";
import { correoValido, normalizarCorreo } from "@/shared/validation/correo";
import { cedulaPanama } from "@/shared/validation/documento";
import { edad as calcularEdad, fechaValida } from "@/shared/validation/fechas";
import { validarCelular } from "@/shared/validation/telefono";
import { limpiarEspacios, nombrePropio, partesNombreValidas, textoConSentido } from "@/shared/validation/textos";
import { POBLACION_NINGUNA, PREFIERO_NO } from "./config/preguntas";
import { MENSAJES, plantilla, txt } from "./config/textos";
import type { ClaveConsentimiento, DefinicionPais, Opcion, PasoDef, PreguntaExtra, ReglaDocumento, Sede, TipoDocumento } from "./config/tipos";
import { esOpcional, opcionesAceptadas } from "./opciones";

/** Valor de la sede (ubicación "libre") o de la ciudad (ubicación "lista") cuando no está en la lista. */
export const CIUDAD_OTRA = "__otra__";

// ---------- 1. Forma ----------
/** Opciones por pregunta que se pueden tener desde el panel. */
export const MAX_OPCIONES = 40;
export const MAX_TEXTO_EXTRA = 300;
/** Id de una pregunta agregada en el panel. */
export const ID_EXTRA = /^n\d{1,4}$/;
const texto = (max = 120) => z.string().max(max).optional().default("");
const lista = z.array(z.string().max(40)).max(MAX_OPCIONES).optional().default([]);
const casilla = z.boolean().optional().default(false);

export const Entrada = z.object({
  sede: texto(40), sedeCercana: texto(40), ciudad: texto(80), ciudadOtra: texto(80), direccion: texto(160),
  nombres: texto(80), apellidos: texto(80), tipoDocumento: texto(20), tipoDocumentoOtro: texto(60), documento: texto(30),
  fechaNacimiento: texto(10), correo: texto(120), whatsapp: texto(30), telefonoAlterno: texto(30),
  acudienteNombres: texto(80), acudienteApellidos: texto(80), acudienteCorreo: texto(120), acudienteTelefono: texto(30),
  acudienteRelacion: texto(20), acudienteRelacionOtra: texto(60),
  grado: texto(20), anioEgreso: texto(4), promedio: texto(6), institucion: texto(120), internet: texto(4), computadora: texto(20),
  autonomia: texto(20), horas: texto(20),
  ocupacion: lista, ocupacionOtra: texto(80), emprendimiento: texto(20), laboral: texto(30), otrasPostulaciones: texto(20), aplicoAntes: texto(4), seleccionadoAntes: texto(4),
  genero: texto(20), poblaciones: lista, poblacionOtra: texto(80), ingresos: texto(20), talla: texto(20),
  vivienda: texto(20), estrato: texto(20), nucleo: texto(20), elementos: lista, servicios: lista,
  conocimiento: texto(20), lenguajes: texto(120), ingles: texto(20),
  canal: texto(20), canalOtro: texto(80), embajador: texto(120),
  // Formato anterior (una sola casilla) y formato nuevo (casillas separadas). Ninguna llega marcada por defecto.
  aceptaDatos: casilla, autorizaAcudiente: casilla, aceptaPrivacidad: casilla, autorizaDatos: casilla,
  // Respuestas a las preguntas agregadas en el panel, por id.
  extra: z.record(z.string().regex(ID_EXTRA), z.union([z.string().max(MAX_TEXTO_EXTRA), z.array(z.string().max(40)).max(MAX_OPCIONES)])).optional(),
});
export type EntradaInscripcion = z.infer<typeof Entrada>;
export type IdCampoEntrada = keyof EntradaInscripcion;
/** Lo que el formulario guarda mientras se llena (todo opcional). */
export type Borrador = Partial<z.input<typeof Entrada>>;

/**
 * Formato del envío. 1 = formulario anterior: una casilla ("aceptaDatos"). 2 = formulario 2027: casillas separadas
 * ("aceptaPrivacidad" y "autorizaDatos"). La API acepta los dos mientras haya pestañas abiertas con el anterior.
 */
export type Formato = 1 | 2;
export function formatoDe(crudo: unknown): Formato {
  return typeof crudo === "object" && crudo !== null && ("aceptaPrivacidad" in crudo || "autorizaDatos" in crudo) ? 2 : 1;
}

// ---------- Datos normalizados (lo que se guarda) ----------
export type DatosInscripcion = {
  sede: string; ciudad: string; ciudadOtra?: string; direccion: string;
  /** true si vive en la ciudad sede; false si vive en otra ciudad y asistiría a esa sede. */
  viveEnSede?: boolean;
  nombres: string; apellidos: string; tipoDocumento: string; tipoDocumentoOtro?: string; documento: string;
  fechaNacimiento: string; edad: number; correo: string; whatsapp: string; telefonoAlterno: string;
  acudiente?: { nombres: string; apellidos: string; correo: string; telefono: string; relacion: string; relacionOtra?: string };
  grado: string; anioEgreso?: number; promedio?: number; institucion: string; internet?: boolean; computadora: string; autonomia: string; horas: string;
  ocupacion: string[]; ocupacionOtra?: string; emprendimiento: string; laboral?: string; otrasPostulaciones: string; aplicoAntes?: boolean; seleccionadoAntes?: boolean;
  genero: string; poblaciones: string[]; poblacionOtra?: string; ingresos: string; talla?: string;
  vivienda?: string; estrato?: string; nucleo?: string; elementos?: string[]; servicios?: string[];
  conocimiento?: string; lenguajes?: string; ingles?: string;
  canal: string; canalOtro?: string; embajador?: string;
  /** Respuestas a las preguntas agregadas en el panel, por id. */
  extra?: Record<string, string | string[] | number>;
  aceptaDatos: true; autorizaAcudiente?: true;
};

// ---------- 2. Condiciones: qué se pregunta a quién ----------
export function edadDe(d: Pick<Borrador, "fechaNacimiento">, hoy: string): number | null {
  return d.fechaNacimiento && fechaValida(d.fechaNacimiento) && d.fechaNacimiento <= hoy ? calcularEdad(d.fechaNacimiento, hoy) : null;
}

export function esMenor(def: DefinicionPais, d: Borrador, hoy: string): boolean {
  const e = edadDe(d, hoy);
  return e !== null && e < def.config.edad.mayoriaDeEdad;
}

/** Sedes de verdad (las que no son parte de otra): a una de ellas se asiste a los encuentros. */
export const sedesReales = (def: DefinicionPais): Sede[] => def.config.sedes.filter((s) => !s.sede);

/** Ciudad sede de una sede (la que se muestra como tarjeta): en "lista" es su primera ciudad; en "libre", la sede. */
export const ciudadSede = (def: DefinicionPais, sede: Sede): string => (def.reglas.ubicacion === "lista" ? sede.ciudades[0] ?? sede.nombre : sede.nombre);

/** Ciudades cercanas (no sede) del país, con la sede a la que asisten, en el orden de la definición. */
export function ciudadesCercanas(def: DefinicionPais): Array<{ ciudad: string; sede: string }> {
  return sedesReales(def).flatMap((s) => (def.reglas.ubicacion === "lista" ? s.ciudades.slice(1) : s.ciudades).map((ciudad) => ({ ciudad, sede: s.id })));
}

/**
 * TODAS las ciudades del país (sedes y cercanas, mezcladas) en orden alfabético, con la sede que les corresponde.
 * La persona solo elige su ciudad; la sede se deduce de aquí y nunca se le pregunta.
 */
export function ciudadesDelPais(def: DefinicionPais): Array<{ ciudad: string; sede: string; esSede: boolean }> {
  const sedes = sedesReales(def).map((s) => ({ ciudad: ciudadSede(def, s), sede: s.id, esSede: true }));
  const cercanas = ciudadesCercanas(def).map((c) => ({ ...c, esSede: false }));
  return [...sedes, ...cercanas].sort((a, b) => a.ciudad.localeCompare(b.ciudad, "es"));
}

/** Una ciudad que vale para ese país: de las que se ofrecen o, si ya se quitó en el panel, de las que se ofrecieron. */
export const ciudadValida = (def: DefinicionPais, ciudad: string) =>
  ciudadesDelPais(def).find((c) => c.ciudad === ciudad) ?? def.config.ciudadesAnteriores?.find((c) => c.ciudad === ciudad);

/** Las ciudades que se muestran para elegir. La que la persona ya tenía elegida sigue a la vista aunque se haya quitado. */
export function ciudadesParaElegir(def: DefinicionPais, elegida: string): Array<{ ciudad: string; sede: string }> {
  const lista = ciudadesDelPais(def), c = elegida && !lista.some((x) => x.ciudad === elegida) ? ciudadValida(def, elegida) : undefined;
  return c ? [...lista, c].sort((a, b) => a.ciudad.localeCompare(b.ciudad, "es")) : lista;
}

/** Id y nombre de todas las sedes del país, también las que ya no se ofrecen. */
export const todasLasSedes = (def: DefinicionPais): { id: string; nombre: string }[] => [...def.config.sedes, ...(def.config.sedesInactivas ?? [])];

/**
 * Sede que corresponde a una ciudad del catálogo (la misma que guarda la inscripción). Sin ciudad, o con una ciudad
 * escrita a mano ("Mi ciudad no está en la lista"), no hay sede.
 */
export function sedeDeCiudad(def: DefinicionPais, ciudad: unknown): string | undefined {
  return typeof ciudad === "string" && ciudad ? ciudadValida(def, ciudad)?.sede : undefined;
}

const CAMPOS_ACUDIENTE = ["acudienteNombres", "acudienteApellidos", "acudienteCorreo", "acudienteTelefono", "acudienteRelacion", "acudienteRelacionOtra"];

/** Casillas de consentimiento que aplican: las del formato del envío y, si es menor, la del adulto responsable. */
export function casillasConsentimiento(def: DefinicionPais, d: Borrador, hoy: string, formato: Formato): string[] {
  const propias = formato === 2 ? ["aceptaPrivacidad", "autorizaDatos"] : ["aceptaDatos"];
  return esMenor(def, d, hoy) ? [...propias, "autorizaAcudiente"] : propias;
}

/** Condiciones puestas en el panel. Una pregunta que depende de otra que no se ve, tampoco se ve. */
function aplicarCondiciones(def: DefinicionPais, d: Borrador, hoy: string, campos: string[], ocultos: Set<string>): void {
  const propias = Object.entries(def.condiciones ?? {});
  for (const [c] of propias) ocultos.delete(c);
  // Una pasada por cada eslabón posible: la cadena más larga tiene tantos como condiciones.
  for (let i = 0, antes = -1; i <= propias.length && antes !== ocultos.size; i++) {
    antes = ocultos.size;
    for (const [c, cond] of propias) {
      if (cond === "siempre") continue;
      if (cond === "menor") {
        if (!esMenor(def, d, hoy)) ocultos.add(c);
        continue;
      }
      const v = def.extras?.[cond.campo] ? d.extra?.[cond.campo] : (d as Record<string, unknown>)[cond.campo];
      const elegida = Array.isArray(v) ? v.includes(cond.opcion) : v === cond.opcion;
      if (!elegida || ocultos.has(cond.campo) || !campos.includes(cond.campo)) ocultos.add(c);
    }
  }
}

/** Campos que se muestran (y se validan) con lo que se lleva respondido. */
export function camposVisibles(def: DefinicionPais, d: Borrador, hoy: string, formato: Formato = 2): Set<string> {
  const { config: cfg, reglas } = def;
  const ocultos = new Set<string>();
  // Ubicación: solo la ciudad (y el texto si no está en la lista). La sede no se pregunta: se deduce de la ciudad.
  ocultos.add("sede").add("sedeCercana");
  if (d.ciudad !== CIUDAD_OTRA) ocultos.add("ciudadOtra");
  if (!cfg.tiposDocumento.find((t) => t.id === d.tipoDocumento)?.conTexto) ocultos.add("tipoDocumentoOtro");
  if (d.acudienteRelacion !== "otro") ocultos.add("acudienteRelacionOtra");
  if (d.grado !== "egresado") ocultos.add("anioEgreso");
  if (!d.ocupacion?.includes("otro")) ocultos.add("ocupacionOtra");
  if (!d.ocupacion?.includes("trabajo")) ocultos.add("laboral");
  if (!reglas.seleccionadoSiempre && d.aplicoAntes !== "si") ocultos.add("seleccionadoAntes");
  if (!d.poblaciones?.includes("otra")) ocultos.add("poblacionOtra");
  if (d.canal !== "otro") ocultos.add("canalOtro");
  if (d.canal !== "embajador") ocultos.add("embajador");
  if (!esMenor(def, d, hoy)) for (const c of CAMPOS_ACUDIENTE) ocultos.add(c);
  const campos = def.pasos.flatMap((p) => p.campos);
  aplicarCondiciones(def, d, hoy, campos, ocultos);
  const delFormulario = campos.filter((c) => !ocultos.has(c));
  return new Set([...delFormulario, ...casillasConsentimiento(def, d, hoy, formato)]);
}

/** Pasos que se muestran: el del adulto responsable solo a menores de edad, y ninguno sin preguntas. */
export function pasosVisibles(def: DefinicionPais, d: Borrador, hoy: string): PasoDef[] {
  const visibles = camposVisibles(def, d, hoy);
  return def.pasos.filter((p) => (p.id !== "acudiente" || esMenor(def, d, hoy)) && p.campos.some((c) => visibles.has(c)));
}

// ---------- Reglas ----------
/** Documento tal como se guarda: sin espacios y, si admite letras, en mayúsculas. */
export function documentoNormalizado(regla: ReglaDocumento, valor: string): string {
  const d = valor.trim();
  if (regla.formato === "cedula_pa") return d.toUpperCase().replace(/\s+/g, "");
  return regla.formato === "alfanumerico" ? d.toUpperCase() : d;
}

/**
 * Con qué se reconoce a la persona: numeración y número. La tarjeta de identidad y la cédula de Colombia comparten
 * número, así que dan la misma clave; en la cédula panameña no cuentan los ceros a la izquierda (8-0123-456).
 */
export function claveDocumento(tipos: TipoDocumento[], tipo: string, documento: string): string {
  const t = tipos.find((x) => x.id === tipo);
  const numero = t?.regla.formato === "cedula_pa" ? documento.split("-").map((p) => p.replace(/^0+(?=\d)/, "")).join("-") : documento;
  return `${t?.numeracion ?? tipo}:${numero}`;
}

/** Lo que el campo deja escribir: descarta al vuelo los caracteres que el formato no admite. */
export function documentoAlEscribir(regla: ReglaDocumento | undefined, valor: string): string {
  if (regla?.formato === "cedula_pa") return valor.replace(/[^0-9A-Za-z-]/g, "").toUpperCase();
  if (regla?.formato === "alfanumerico") return valor.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  return valor.replace(/\D/g, "");
}

/** Forma y longitud del tipo de documento, sin repetir un único carácter (111111). */
function documentoValido(regla: ReglaDocumento, valor: string): boolean {
  const d = documentoNormalizado(regla, valor);
  if (regla.formato === "cedula_pa") return cedulaPanama(d);
  const forma = regla.formato === "alfanumerico" ? /^[0-9A-Z]+$/ : /^\d+$/;
  return forma.test(d) && d.length >= regla.min && d.length <= regla.max && !/^(.)\1+$/.test(d);
}

const opcionValida = (opciones: Opcion[], id: string) => opciones.some((o) => o.id === id);
/** Opciones que no se pueden combinar con otras ("Ninguna de las anteriores", "Prefiero no responder"). */
const EXCLUYENTES = [POBLACION_NINGUNA, PREFIERO_NO.id];

/** Respuesta a una pregunta agregada en el panel: el valor que se guarda, nada si la dejó vacía y podía, o qué falla. */
function revisarExtra(def: DefinicionPais, id: string, q: PreguntaExtra, crudo: string | string[] | undefined): { valor?: string | string[] | number } | { error: keyof typeof MENSAJES } {
  const lista = Array.isArray(crudo) ? [...new Set(crudo)] : [], v = typeof crudo === "string" ? limpiarEspacios(crudo) : "";
  const eligio = q.tipo === "varias" ? lista.length > 0 : v !== "";
  if (!eligio) return esOpcional(def, id) ? {} : { error: q.tipo === "varias" ? "elegirAlMenosUna" : q.tipo === "una" ? "elegir" : "obligatorio" };
  if (q.tipo === "texto") return { valor: v };
  if (q.tipo === "fecha") return fechaValida(v) ? { valor: v } : { error: "fecha" };
  if (q.tipo === "numero") {
    const n = /^\d{1,9}([.,]\d{1,2})?$/.test(v) ? Number(v.replace(",", ".")) : NaN;
    if (Number.isNaN(n)) return { error: "numero" };
    return q.limites && (n < q.limites.min || n > q.limites.max) ? { error: "rango" } : { valor: n };
  }
  const valen = opcionesAceptadas(def, id);
  if (q.tipo === "una") return opcionValida(valen, v) ? { valor: v } : { error: "elegir" };
  if (!lista.every((x) => opcionValida(valen, x)) || (lista.length > 1 && lista.some((x) => EXCLUYENTES.includes(x)))) return { error: "elegir" };
  return { valor: lista };
}

export type Errores = Record<string, string>;
export type Revision = {
  errores: Errores;
  datos?: DatosInscripcion;
  /** Consentimientos aceptados en este envío (claves), para guardarlos con versión y fecha. */
  consentimientos?: ClaveConsentimiento[];
};

/**
 * Revisa una inscripción con la definición del país. Solo revisa los campos visibles.
 * @param hoy      fecha de referencia "AAAA-MM-DD" (para la edad y el año de egreso)
 * @param formato  1 = formulario anterior (una casilla), 2 = formulario 2027 (casillas separadas)
 */
export function revisar(def: DefinicionPais, d: EntradaInscripcion, hoy: string, formato: Formato = 2): Revision {
  const { config: cfg, reglas } = def;
  const tr = cfg.trato;
  const m = (k: keyof typeof MENSAJES, valores: Record<string, string | number> = {}) => plantilla(txt(MENSAJES[k], tr), valores);
  const visibles = camposVisibles(def, d, hoy, formato);
  const ve = (campo: string) => visibles.has(campo);
  const errores: Errores = {};
  const error = (campo: string, mensaje: string) => {
    if (ve(campo) && !errores[campo]) errores[campo] = mensaje;
  };
  const vacio = (v: string) => limpiarEspacios(v) === "";

  type CampoTexto = { [K in IdCampoEntrada]: EntradaInscripcion[K] extends string ? K : never }[IdCampoEntrada];
  type CampoLista = { [K in IdCampoEntrada]: EntradaInscripcion[K] extends string[] ? K : never }[IdCampoEntrada];

  const exige = (campo: string) => !esOpcional(def, campo);
  /** Una opción de la lista. Si es opcional, deja pasar el vacío. Devuelve el valor si es válido y visible. */
  const unica = (campo: CampoTexto): string | undefined => {
    if (!ve(campo)) return undefined;
    const v = d[campo];
    if (vacio(v)) {
      if (exige(campo)) error(campo, m("elegir"));
      return undefined;
    }
    if (!opcionValida(opcionesAceptadas(def, campo), v)) {
      error(campo, m("elegir"));
      return undefined;
    }
    return v;
  };
  /** Varias opciones de la lista (al menos una). */
  const varias = (campo: CampoLista): string[] | undefined => {
    if (!ve(campo)) return undefined;
    const v = d[campo];
    if (!v.length) {
      if (exige(campo)) error(campo, m("elegirAlMenosUna"));
    } else if (!v.every((o) => opcionValida(opcionesAceptadas(def, campo), o))) error(campo, m("elegir"));
    return [...new Set(v)];
  };
  /** Texto libre visible, ya limpio. */
  const libre = (campo: CampoTexto, min = 2, falta: keyof typeof MENSAJES = "cual", malo: keyof typeof MENSAJES = "texto"): string | undefined => {
    if (!ve(campo)) return undefined;
    const v = d[campo];
    if (vacio(v)) {
      if (exige(campo)) error(campo, m(falta));
    } else if (!textoConSentido(v, min)) error(campo, m(malo));
    return limpiarEspacios(v) || undefined;
  };
  const nombre = (campo: CampoTexto) => {
    const v = d[campo];
    if (vacio(v)) error(campo, m("obligatorio"));
    else if (!partesNombreValidas(v)) error(campo, m("nombre"));
  };
  const correo = (campo: CampoTexto) => {
    const v = normalizarCorreo(d[campo]);
    if (!v) error(campo, m("obligatorio"));
    else if (!correoValido(v)) error(campo, m("correo"));
    return v;
  };
  const celular = (campo: CampoTexto) => {
    const v = d[campo];
    if (!ve(campo)) return "";
    const r = validarCelular(v, cfg.telefono);
    if (vacio(v)) {
      if (exige(campo)) error(campo, m("obligatorio"));
    } else if (!r.ok) error(campo, m("celular", { ejemplo: TELEFONOS[cfg.telefono].ejemplo }));
    return r.ok ? r.e164 : "";
  };

  // Ubicación
  // La persona elige su ciudad de la lista del país (o escribe la suya). La sede se deduce de la ciudad; si escribió
  // otra ciudad, queda sin sede. Compatibilidad: el formulario anterior de Uruguay también enviaba la sede elegida
  // (con "Otra" la persona la elegía a mano): si llega y es válida, se respeta en ese caso.
  const enLista = ciudadValida(def, d.ciudad);
  if (vacio(d.ciudad)) error("ciudad", m("elegir"));
  else if (d.ciudad !== CIUDAD_OTRA && !enLista) error("ciudad", m("elegir"));
  const ciudad = d.ciudad;
  const ciudadOtra = libre("ciudadOtra");
  const sedeEnviada = sedesReales(def).find((s) => s.id === d.sede)?.id;
  const sede = enLista ? enLista.sede : d.ciudad === CIUDAD_OTRA ? (sedeEnviada ?? "") : undefined;
  const viveEnSede = !!enLista?.esSede;
  const direccion = libre("direccion", 5, "obligatorio", "direccion") ?? "";

  // Datos personales
  nombre("nombres");
  nombre("apellidos");
  const tipo = cfg.tiposDocumento.find((t) => t.id === d.tipoDocumento);
  if (!tipo) error("tipoDocumento", m("elegir"));
  const tipoDocumentoOtro = libre("tipoDocumentoOtro");
  if (vacio(d.documento)) error("documento", m("obligatorio"));
  else if (tipo && !documentoValido(tipo.regla, d.documento)) {
    error("documento", m(tipo.regla.formato === "numerico" ? "documento" : tipo.regla.formato === "cedula_pa" ? "documentoCedulaPa" : "documentoAlfanumerico"));
  }
  let edad: number | null = null;
  if (vacio(d.fechaNacimiento)) error("fechaNacimiento", m("obligatorio"));
  else if (!fechaValida(d.fechaNacimiento) || d.fechaNacimiento < "1940-01-01") error("fechaNacimiento", m("fecha"));
  else if (d.fechaNacimiento > hoy) error("fechaNacimiento", m("fechaFutura"));
  else {
    edad = calcularEdad(d.fechaNacimiento, hoy);
    if (edad < cfg.edad.minima) error("fechaNacimiento", m("edadMinima", { min: cfg.edad.minima }));
  }
  const correoN = correo("correo");
  const whatsapp = celular("whatsapp");
  const alterno = celular("telefonoAlterno");
  if (whatsapp && alterno && whatsapp === alterno) error("telefonoAlterno", m("alternoIgual"));

  // Adulto responsable (solo menores)
  const menor = ve("acudienteNombres");
  let acudiente: DatosInscripcion["acudiente"];
  if (menor) {
    nombre("acudienteNombres");
    nombre("acudienteApellidos");
    const c = correo("acudienteCorreo");
    const t = celular("acudienteTelefono");
    unica("acudienteRelacion");
    const relacionOtra = libre("acudienteRelacionOtra");
    acudiente = {
      nombres: nombrePropio(d.acudienteNombres), apellidos: nombrePropio(d.acudienteApellidos), correo: c, telefono: t,
      relacion: d.acudienteRelacion, relacionOtra,
    };
  }

  // Estudios y disponibilidad
  const grado = unica("grado") ?? "";
  let anioEgreso: number | undefined;
  if (ve("anioEgreso")) {
    const anioHoy = Number(hoy.slice(0, 4));
    const a = Number(d.anioEgreso);
    if (vacio(d.anioEgreso)) {
      if (exige("anioEgreso")) error("anioEgreso", m("obligatorio"));
    } else if (!/^\d{4}$/.test(d.anioEgreso.trim()) || a < 1980 || a > anioHoy) error("anioEgreso", m("anio"));
    else anioEgreso = a;
  }
  let promedio: number | undefined;
  if (ve("promedio")) {
    const p = d.promedio.trim().replace(",", ".");
    if (!p) {
      if (exige("promedio")) error("promedio", m("obligatorio"));
    } else {
      const n = /^\d{1,2}(\.\d{1,2})?$/.test(p) ? Number(p) : NaN;
      if (!(n >= cfg.escalaNotas.min && n <= cfg.escalaNotas.max)) error("promedio", m("promedio", cfg.escalaNotas));
      else promedio = n;
    }
  }
  const institucion = libre("institucion", 3, "obligatorio") ?? "";
  const internet = unica("internet");
  const computadora = unica("computadora") ?? "";
  const autonomia = unica("autonomia") ?? "";
  const horas = unica("horas") ?? "";

  // Perfil
  const ocupacion = varias("ocupacion") ?? [];
  const ocupacionOtra = libre("ocupacionOtra");
  const emprendimiento = unica("emprendimiento") ?? "";
  const laboral = unica("laboral");
  const otrasPostulaciones = unica("otrasPostulaciones") ?? "";
  const aplicoAntes = unica("aplicoAntes");
  const seleccionadoAntes = unica("seleccionadoAntes");

  // Sociodemográficos
  const genero = unica("genero") ?? "";
  const poblaciones = varias("poblaciones") ?? [];
  if (reglas.poblacionUnica && poblaciones.length > 1) error("poblaciones", m("elegir"));
  else if (poblaciones.length > 1 && poblaciones.some((p) => EXCLUYENTES.includes(p))) error("poblaciones", m("elegir"));
  const poblacionOtra = libre("poblacionOtra");
  const ingresos = unica("ingresos") ?? "";
  const talla = unica("talla");
  const vivienda = unica("vivienda");
  const estrato = unica("estrato");
  const nucleo = unica("nucleo");
  const elementos = varias("elementos");
  const servicios = varias("servicios");

  // Información adicional
  const conocimiento = unica("conocimiento");
  const lenguajes = ve("lenguajes") ? limpiarEspacios(d.lenguajes) || undefined : undefined;
  if (!lenguajes && exige("lenguajes")) error("lenguajes", m("obligatorio"));
  const ingles = unica("ingles");
  const canal = unica("canal") ?? "";
  const canalOtro = libre("canalOtro");
  const embajador = libre("embajador");

  // Preguntas agregadas en el panel
  const extra: NonNullable<DatosInscripcion["extra"]> = {};
  for (const [id, q] of Object.entries(def.extras ?? {})) {
    if (!ve(id)) continue;
    const r = revisarExtra(def, id, q, d.extra?.[id]);
    if ("error" in r) error(id, m(r.error, q.limites));
    else if (r.valor !== undefined) extra[id] = r.valor;
  }

  // Autorización. Cada casilla es independiente y ninguna llega marcada.
  if (formato === 2) {
    if (!d.aceptaPrivacidad) error("aceptaPrivacidad", m("aceptar"));
    if (!d.autorizaDatos) error("autorizaDatos", m("aceptar"));
  } else if (!d.aceptaDatos) error("aceptaDatos", m("aceptar"));
  if (menor && !d.autorizaAcudiente) error("autorizaAcudiente", m("acudienteAutoriza"));

  if (Object.keys(errores).length || !tipo || sede === undefined || edad === null) return { errores };

  return {
    errores,
    consentimientos: [...(formato === 2 ? (["privacidad", "datos"] as const) : (["datos"] as const)), ...(menor ? (["acudiente"] as const) : [])],
    datos: {
      sede, ciudad, ciudadOtra, viveEnSede, direccion,
      nombres: nombrePropio(d.nombres), apellidos: nombrePropio(d.apellidos), tipoDocumento: tipo.id,
      tipoDocumentoOtro, documento: documentoNormalizado(tipo.regla, d.documento),
      fechaNacimiento: d.fechaNacimiento, edad, correo: correoN, whatsapp, telefonoAlterno: alterno, acudiente,
      grado, anioEgreso, promedio, institucion, internet: internet === undefined ? undefined : internet === "si",
      computadora, autonomia, horas, ocupacion, ocupacionOtra, emprendimiento, laboral, otrasPostulaciones,
      aplicoAntes: aplicoAntes === undefined ? undefined : aplicoAntes === "si",
      seleccionadoAntes: seleccionadoAntes === undefined ? undefined : seleccionadoAntes === "si",
      genero, poblaciones, poblacionOtra, ingresos, talla, vivienda, estrato, nucleo, elementos, servicios, conocimiento, lenguajes, ingles,
      canal, canalOtro, embajador,
      ...(Object.keys(extra).length ? { extra } : {}),
      aceptaDatos: true, autorizaAcudiente: menor ? true : undefined,
    },
  };
}

/** Errores solo de los campos de un paso (para validar al pulsar "Siguiente"). */
export function erroresDelPaso(errores: Errores, paso: Pick<PasoDef, "campos">): Errores {
  return Object.fromEntries(Object.entries(errores).filter(([c]) => paso.campos.includes(c)));
}

/** Primer paso (en orden) que tiene errores, o undefined. */
export function primerPasoConErrores<P extends Pick<PasoDef, "campos">>(errores: Errores, pasos: P[]): P | undefined {
  return pasos.find((p) => Object.keys(erroresDelPaso(errores, p)).length > 0);
}

// ---------- 3. Esquema zod completo ----------
export function esquemaInscripcion(def: DefinicionPais, hoy: string, formato: Formato = 2) {
  return Entrada.transform((d, ctx) => {
    const r = revisar(def, d, hoy, formato);
    if (!r.datos) {
      for (const [campo, mensaje] of Object.entries(r.errores)) ctx.addIssue({ code: "custom", path: [campo], message: mensaje });
      if (!Object.keys(r.errores).length) ctx.addIssue({ code: "custom", path: [], message: "Datos incompletos" });
      return z.NEVER;
    }
    return r.datos;
  });
}

/** Revisión desde un borrador del navegador (completa con valores vacíos lo que falte). */
export function revisarBorrador(def: DefinicionPais, borrador: Borrador, hoy: string, formato: Formato = 2): Revision {
  const forma = Entrada.safeParse(borrador);
  if (!forma.success) return { errores: {} };
  return revisar(def, forma.data, hoy, formato);
}
