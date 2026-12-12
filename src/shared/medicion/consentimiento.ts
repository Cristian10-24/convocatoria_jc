// Lógica del consentimiento de cookies (sin React, para poder probarla): leer y guardar la elección, avisar a GTM
// (Consent Mode v2 básico) y, al quitar un permiso, borrar las cookies de esa categoría y cortar los envíos.
// - Analítica → analytics_storage. Publicidad → ad_storage, ad_user_data y ad_personalization.
// - La elección vale 6 meses y solo con la versión vigente del aviso (VERSION_AVISO): si cambia, se vuelve a preguntar.
import { VERSION_AVISO } from "./cookies";
import { CLAVE_CONSENTIMIENTO, DIAS_CONSENTIMIENTO, medir, type Consentimiento } from "./eventos";

export type Guardado = { a: boolean; p: boolean; t: number; v: string };
type Lector = Pick<Storage, "getItem">;
type Escritor = Pick<Storage, "setItem"> & Partial<Pick<Storage, "removeItem">>;

/** La elección guardada si es válida, vigente y de esta versión del aviso; si no, null (se pregunta). */
export function leerConsentimiento(almacen: Lector | undefined, ahora = Date.now(), version = VERSION_AVISO): Consentimiento | null {
  try {
    const g = JSON.parse(almacen?.getItem(CLAVE_CONSENTIMIENTO) ?? "null") as Partial<Guardado> | null;
    if (!g || typeof g.a !== "boolean" || typeof g.p !== "boolean" || typeof g.t !== "number" || g.v !== version) return null;
    if (ahora - g.t >= DIAS_CONSENTIMIENTO * 864e5 || g.t > ahora + 864e5) return null;
    return { analitica: g.a, publicidad: g.p };
  } catch {
    return null;
  }
}

export function guardarConsentimiento(c: Consentimiento, almacen: Escritor | undefined, ahora = Date.now()): void {
  try {
    almacen?.setItem(CLAVE_CONSENTIMIENTO, JSON.stringify({ a: c.analitica, p: c.publicidad, t: ahora, v: VERSION_AVISO } satisfies Guardado));
  } catch {
    /* navegador sin almacenamiento: se vuelve a preguntar en la próxima página */
  }
}

/** Cookies de cada categoría que viven en nuestro dominio (fr está en facebook.com y no se puede borrar desde aquí). */
export const ES_DE: Record<"analitica" | "publicidad", (nombre: string) => boolean> = {
  analitica: (n) => n === "_ga" || /^_ga_[A-Z0-9]+$/i.test(n) || n === "_gid" || /^_gat/.test(n),
  publicidad: (n) => n === "_fbp" || n === "_fbc",
};

/** Dominios desde los que se puede haber creado una cookie: sin dominio, el propio y cada dominio padre (GA4 usa el
 *  más alto posible, p. ej. .tocaunavida.org). No incluye el dominio de primer nivel solo. */
export function dominiosPosibles(host: string): string[] {
  const partes = host.split(".");
  const fuera = [""];
  if (partes.length < 2 || /^[\d.]+$/.test(host) || host.includes(":")) return [...fuera, host];
  for (let i = 0; i <= partes.length - 2; i++) {
    const d = partes.slice(i).join(".");
    fuera.push(d, `.${d}`);
  }
  return fuera;
}

type Documento = { cookie: string };

/** Borra las cookies de una categoría (con todas las combinaciones de dominio). Devuelve los nombres borrados. */
export function borrarCookies(categoria: keyof typeof ES_DE, doc: Documento, host: string): string[] {
  const nombres = doc.cookie.split(";").map((c) => c.split("=")[0]!.trim()).filter((n) => n && ES_DE[categoria](n));
  for (const n of nombres) {
    for (const d of dominiosPosibles(host)) {
      doc.cookie = `${n}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/${d ? `; domain=${d}` : ""}`;
    }
  }
  return [...new Set(nombres)];
}

/** Claves que el píxel de Meta deja en el almacenamiento local de nuestro dominio (vistas en el escaneo). */
export const CLAVES_LOCALES_META = ["lastExternalReferrer", "lastExternalReferrerTime"];

export type VentanaMedicion = {
  gtag?: (...a: unknown[]) => void;
  fbq?: (...a: unknown[]) => void;
  __jcConsentimiento?: Consentimiento | null;
  [clave: string]: unknown;
};

/**
 * Aplica una elección: Consent Mode, guarda, corta lo que se apaga y mide. Las cookies de las categorías apagadas se
 * borran siempre (también las que quedaron de una elección anterior o de otra versión del aviso).
 */
export function aplicarConsentimiento(
  c: Consentimiento,
  w: VentanaMedicion,
  entorno: { doc?: Documento; host?: string; almacen?: Escritor; ahora?: number } = {},
): { borradas: string[] } {
  const ad = c.publicidad ? "granted" : "denied";
  w.gtag?.("consent", "update", { analytics_storage: c.analitica ? "granted" : "denied", ad_storage: ad, ad_user_data: ad, ad_personalization: ad });
  w.__jcConsentimiento = c;
  guardarConsentimiento(c, entorno.almacen, entorno.ahora);
  const borradas: string[] = [];
  const { doc, host } = entorno;
  // Analítica: además de borrar, GA4 deja de enviar con ga-disable-<id> (el id sale del nombre de la cookie _ga_<id>).
  // Se recuerdan los id vistos para poder reactivar GA4 en la misma página aunque la cookie ya no esté.
  const vistos = doc ? doc.cookie.split(";").map((x) => /^\s*_ga_([A-Z0-9]+)=/i.exec(x)?.[1]).filter((x): x is string => !!x) : [];
  const idsGa = [...new Set([...((w.__jcGaIds as string[] | undefined) ?? []), ...vistos])];
  w.__jcGaIds = idsGa;
  for (const id of idsGa) w[`ga-disable-G-${id}`] = !c.analitica;
  if (!c.analitica && doc && host) borradas.push(...borrarCookies("analitica", doc, host));
  // Publicidad: el píxel deja de enviar (consent revoke) y se borran _fbp, _fbc y sus claves locales.
  try {
    w.fbq?.("consent", c.publicidad ? "grant" : "revoke");
  } catch {
    /* el píxel nunca rompe la página */
  }
  if (!c.publicidad && doc && host) borradas.push(...borrarCookies("publicidad", doc, host));
  if (!c.publicidad) {
    try {
      for (const k of CLAVES_LOCALES_META) entorno.almacen?.removeItem?.(k);
    } catch {
      /* sin almacenamiento */
    }
  }
  const tipo = c.analitica && c.publicidad ? "todas" : !c.analitica && !c.publicidad ? "opcionales_rechazadas" : "personalizado";
  medir("consentimiento_actualizado", { consentimiento: tipo, analitica: c.analitica, publicidad: c.publicidad });
  return { borradas };
}
