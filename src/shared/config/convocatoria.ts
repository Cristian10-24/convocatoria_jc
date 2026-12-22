// Configuración de la convocatoria por país que se cambia SIN tocar código. Manda lo guardado desde el panel («Países y
// fechas», ver shared/convocatoria/almacen.ts); un país sin nada guardado usa la variable CONVOCATORIA_CONFIG (JSON).
// La usan dos módulos: las landings (estado, fecha de cierre y botones) y la inscripción (¿se aceptan envíos?).
// Por eso vive en shared/. Se valida PAÍS POR PAÍS: si la entrada de un país está mal, solo ese país queda en
// "próxima" (muy pronto) y se registra en el log; los demás siguen con su configuración. Así un error de tipeo en
// un país no publica un botón roto, no abre ese país por accidente y no apaga a los otros.
import { z } from "zod";
import { aLocal, DESFASE_PAIS, faseDe, instantes, limiteALocal, type FasePais, type Modo, type Programacion } from "./calendario";
import { PAISES, esPais, type PaisSlug } from "./paises";

export { DESFASE_PAIS };

/** Lo que pasa al tocar un botón de la landing. */
export const Accion = z.discriminatedUnion("tipo", [
  /** Va a una URL externa (p. ej. Google Forms). conUtm = agrega los utm_* con los que llegó la visita. */
  z.object({ tipo: z.literal("enlace"), url: z.string().url().startsWith("https://"), nuevaPestana: z.boolean().optional(), conUtm: z.boolean().optional() }),
  /** Va a otra página de esta misma app (p. ej. "/inscripcion/uy"). */
  z.object({ tipo: z.literal("ruta"), ruta: z.string().regex(/^\/[^/]/, "Debe empezar con / (ruta interna)") }),
  /** Baja a una sección de la misma página. */
  z.object({ tipo: z.literal("ancla"), id: z.string().regex(/^[a-z0-9-]+$/) }),
  /** No navega: emite el evento de ventana "convocatoria:accion" con este nombre. */
  z.object({ tipo: z.literal("evento"), nombre: z.string().min(1).max(60) }),
  /** Botón visible pero inactivo (convocatoria sin abrir o sin destino confirmado). */
  z.object({ tipo: z.literal("pendiente"), texto: z.string().max(60).optional() }),
]);
export type Accion = z.infer<typeof Accion>;

/** Botones de la landing. Los "postular-*" heredan de "postular" si no tienen configuración propia. */
export const BOTONES = ["postular", "postular-hero", "postular-requisitos", "postular-cierre", "postular-barra", "ver-ruta", "contacto"] as const;
export type IdBoton = (typeof BOTONES)[number];

/** "mantenimiento" apaga un país desde Vercel sin tocar código: la landing y el formulario muestran el aviso. */
export const EstadoConvocatoria = z.enum(["proxima", "abierta", "cerrada", "mantenimiento"]);
export type EstadoConvocatoria = z.infer<typeof EstadoConvocatoria>;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Cómo se llama la etapa de inscripción en cada país. Uruguay está en "preinscripciones"; los demás usan el término
 * genérico "inscripciones" hasta que abran. Se cambia sin tocar código con `etapa` en CONVOCATORIA_CONFIG.
 */
export const Etapa = z.enum(["inscripciones", "preinscripciones"]);
export type Etapa = z.infer<typeof Etapa>;
export const ETAPA_POR_DEFECTO: Record<PaisSlug, Etapa> = { uy: "preinscripciones", col: "inscripciones", ecu: "inscripciones", pan: "inscripciones" };

/** Configuración de un país (en contenido.ts o en la variable de entorno). */
export const ConfigPais = z.object({
  estado: EstadoConvocatoria.optional(),
  /** Último día para inscribirse (AAAA-MM-DD). Pasado ese día, "abierta" se trata como "cerrada". */
  cierra: z.string().regex(FECHA).optional(),
  /**
   * Horas de prórroga después del cierre, solo para quien ya había empezado su formulario (p. ej. 6 = hasta las
   * 6:00 a. m., hora de Bogotá). Sin ella no hay prórroga. Solo aplica con `cierra`: poner "cerrada" cierra de una vez.
   */
  prorrogaHoras: z.number().int().min(0).max(72).optional(),
  /** Nombre de la etapa ("inscripciones" o "preinscripciones"); sin él, el de ETAPA_POR_DEFECTO. */
  etapa: Etapa.optional(),
  acciones: z.partialRecord(z.enum(BOTONES), Accion).optional(),
});
export type ConfigPais = z.infer<typeof ConfigPais>;
export const ConfigEntorno = z.partialRecord(z.enum(PAISES), ConfigPais);

/** Configuración de todos los países. `programacion` (lo guardado en el panel) manda sobre estado, cierra y prorrogaHoras. */
export type Configuracion = Partial<Record<PaisSlug, ConfigPais & { programacion?: Programacion }>>;

/**
 * Lee CONVOCATORIA_CONFIG y valida cada país por separado. Un país con la entrada inválida queda en "proxima";
 * una clave que no es un país se ignora. Si el texto ni siquiera es JSON no hay forma de separar países: se
 * ignora entero y cada país usa su configuración por defecto. Todo queda en el log, nunca lanza.
 */
export function leerConfigEntorno(texto = process.env.CONVOCATORIA_CONFIG): Configuracion {
  if (!texto?.trim()) return {};
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    console.error("[convocatoria] CONVOCATORIA_CONFIG no es JSON; se ignora.");
    return {};
  }
  if (typeof crudo !== "object" || crudo === null || Array.isArray(crudo)) {
    console.error("[convocatoria] CONVOCATORIA_CONFIG debe ser un objeto con los países como claves; se ignora.");
    return {};
  }
  const config: Configuracion = {};
  for (const [clave, valor] of Object.entries(crudo)) {
    if (!esPais(clave)) {
      console.error(`[convocatoria] CONVOCATORIA_CONFIG: "${clave}" no es un país (${PAISES.join(", ")}); se ignora.`);
      continue;
    }
    const r = ConfigPais.safeParse(valor);
    if (r.success) config[clave] = r.data;
    else {
      const detalle = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      console.error(`[convocatoria] CONVOCATORIA_CONFIG: la entrada de "${clave}" no es válida; ese país queda en "muy pronto". ${detalle}`);
      config[clave] = { estado: "proxima" };
    }
  }
  return config;
}

/**
 * Fin del día de cierre. Se toma la hora de Bogotá/Panamá/Quito (UTC-5), la más tardía de los 4 países,
 * igual que la cuenta regresiva de la landing.
 */
export function finDelCierre(cierra: string, desfase = "-05:00"): number {
  return new Date(`${cierra}T23:59:59${desfase}`).getTime();
}

const ESTADO_DE_FASE: Record<FasePais, EstadoConvocatoria> = { pronto: "proxima", programada: "proxima", abierta: "abierta", pausada: "mantenimiento", prorroga: "cerrada", cerrada: "cerrada" };

/**
 * Estado efectivo de un país: panel → entorno → configuración del país → "proxima".
 * "abierta" con fecha de cierre ya pasada se trata como "cerrada".
 */
export function estadoConvocatoria(
  pais: PaisSlug,
  opciones: { delPais?: ConfigPais; entorno?: Configuracion; ahora?: number } = {},
): { estado: EstadoConvocatoria; cierra?: string } {
  const entorno = (opciones.entorno ?? leerConfigEntorno())[pais];
  if (entorno?.programacion) return { estado: ESTADO_DE_FASE[faseDe(entorno.programacion, pais, opciones.ahora ?? Date.now())], cierra: entorno.programacion.cierra?.slice(0, 10) };
  const estado = entorno?.estado ?? opciones.delPais?.estado ?? "proxima";
  const cierra = entorno?.cierra ?? opciones.delPais?.cierra;
  if (estado === "abierta" && cierra && (opciones.ahora ?? Date.now()) > finDelCierre(cierra)) return { estado: "cerrada", cierra };
  return { estado, cierra };
}

/** `abreEn` solo viene con una apertura programada que todavía no llega. */
export type Plazo = { fase: EstadoConvocatoria | "prorroga"; abreEn?: number; cierraEn?: number; prorrogaHasta?: number };

/**
 * Como `estadoConvocatoria`, pero distingue la prórroga: pasado el cierre y hasta `prorrogaHasta` solo se aceptan
 * inscripciones de quien ya había empezado (lo comprueba el servidor, ver inscripcion/plazo.ts).
 */
export function plazoConvocatoria(pais: PaisSlug, opciones: { entorno?: Configuracion; ahora?: number } = {}): Plazo {
  const entorno = opciones.entorno ?? leerConfigEntorno();
  const ahora = opciones.ahora ?? Date.now();
  const programacion = entorno[pais]?.programacion;
  if (programacion) {
    const fase = faseDe(programacion, pais, ahora);
    const { abreEn, cierraEn, prorrogaHasta } = instantes(programacion, pais);
    return { fase: fase === "prorroga" ? fase : ESTADO_DE_FASE[fase], abreEn: fase === "programada" ? abreEn : undefined, cierraEn, prorrogaHasta };
  }
  const { estado, cierra } = estadoConvocatoria(pais, { entorno, ahora });
  // finDelCierre es 23:59:59: el cierre es el segundo siguiente, la medianoche.
  const cierraEn = cierra ? finDelCierre(cierra) + 1000 : undefined;
  const horas = entorno[pais]?.prorrogaHoras ?? 0;
  const prorrogaHasta = cierraEn && horas ? cierraEn + horas * 3_600_000 : undefined;
  // Solo si cerró por fecha: un país puesto a mano en "cerrada" no tiene prórroga.
  const cerroPorFecha = estado === "cerrada" && entorno[pais]?.estado === "abierta";
  return { fase: cerroPorFecha && prorrogaHasta && ahora < prorrogaHasta ? "prorroga" : estado, cierraEn, prorrogaHasta };
}

/** Nombre de la etapa de inscripción del país: CONVOCATORIA_CONFIG → valor por defecto del país. */
export function etapaDe(pais: PaisSlug, entorno: Configuracion = leerConfigEntorno()): Etapa {
  return entorno[pais]?.etapa ?? ETAPA_POR_DEFECTO[pais];
}

/** "preinscripciones" → "Preinscripciones" (para rótulos al inicio de frase). */
export const etapaMayuscula = (etapa: Etapa): string => etapa.charAt(0).toUpperCase() + etapa.slice(1);

const MODO_DE_ESTADO: Record<EstadoConvocatoria, Modo> = { proxima: "pronto", abierta: "abierta", cerrada: "cerrada", mantenimiento: "pausada" };

/** Programación vigente de un país. Si nunca se guardó desde el panel, la equivalente a CONVOCATORIA_CONFIG. */
export function programacionDe(pais: PaisSlug, config: Configuracion): Programacion {
  const c = config[pais];
  if (c?.programacion) return c.programacion;
  const { cierraEn, prorrogaHasta } = plazoConvocatoria(pais, { entorno: config });
  return {
    modo: MODO_DE_ESTADO[c?.estado ?? "proxima"],
    ...(cierraEn ? { cierra: limiteALocal(cierraEn, pais) } : {}),
    ...(prorrogaHasta ? { prorroga: aLocal(prorrogaHasta, pais) } : {}),
  };
}

/**
 * Resumen corto de lo que el público ve de un país. La página lleva el suyo y lo compara con el del servidor: si no
 * coinciden, esa página quedó vieja (ver shared/ui/EstadoAlDia.tsx).
 */
export function huellaDe(pais: PaisSlug, config: Configuracion, ahora = Date.now()): string {
  const { fase, abreEn } = plazoConvocatoria(pais, { entorno: config, ahora });
  return abreEn ? `${fase}:${abreEn}` : fase;
}
