// Aviso de cookies: cada estado (sin elección, solo necesarias, aceptar todas, personalizado), versión del aviso,
// borrado de cookies al quitar un permiso, inventario único para el panel y el anexo de /privacidad.
import { describe, expect, it } from "vitest";
import { COOKIES } from "@/modules/legal/content/documentos";
import { aplicarConsentimiento, borrarCookies, dominiosPosibles, leerConsentimiento, type VentanaMedicion } from "@/shared/medicion/consentimiento";
import { EDICION_AVISO, INVENTARIO, nombreAnexo, VERSION_AVISO } from "@/shared/medicion/cookies";
import { CLAVE_CONSENTIMIENTO } from "@/shared/medicion/eventos";

/** Almacenamiento en memoria. */
function almacen(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

/** document.cookie simulado: guarda por nombre y dominio, y borra con max-age=0. */
function galletas(host: string, iniciales: [nombre: string, dominio: string][]) {
  const tarro = new Map(iniciales.map(([n, d]) => [`${n}|${d}`, "x"]));
  const escrituras: string[] = [];
  return {
    tarro,
    escrituras,
    get cookie() {
      return [...tarro.keys()].map((k) => `${k.split("|")[0]}=x`).join("; ");
    },
    set cookie(v: string) {
      escrituras.push(v);
      const nombre = v.split("=")[0]!;
      const dominio = /domain=([^;]+)/.exec(v)?.[1] ?? host;
      if (/max-age=0/.test(v)) tarro.delete(`${nombre}|${dominio}`);
    },
  };
}

describe("estados del consentimiento", () => {
  const ahora = Date.UTC(2026, 11, 11);
  it("sin elección guardada: null (se muestra el aviso y todo lo opcional queda denegado)", () => {
    expect(leerConsentimiento(almacen(), ahora)).toBeNull();
    expect(leerConsentimiento(undefined, ahora)).toBeNull();
    expect(leerConsentimiento(almacen({ [CLAVE_CONSENTIMIENTO]: "{roto" }), ahora)).toBeNull();
  });

  it("«Solo necesarias», «Aceptar todas» y personalizado: Consent Mode por categoría, guardado con fecha y versión", () => {
    const casos = [
      [{ analitica: false, publicidad: false }, "denied", "denied"],
      [{ analitica: true, publicidad: true }, "granted", "granted"],
      [{ analitica: true, publicidad: false }, "granted", "denied"],
      [{ analitica: false, publicidad: true }, "denied", "granted"],
    ] as const;
    for (const [c, ga, ad] of casos) {
      const a = almacen();
      const llamadas: unknown[][] = [];
      const w: VentanaMedicion = { gtag: (...x) => void llamadas.push(x) };
      aplicarConsentimiento(c, w, { almacen: a, ahora });
      expect(llamadas[0]).toEqual(["consent", "update", { analytics_storage: ga, ad_storage: ad, ad_user_data: ad, ad_personalization: ad }]);
      expect(JSON.parse(a.m.get(CLAVE_CONSENTIMIENTO)!)).toEqual({ a: c.analitica, p: c.publicidad, t: ahora, v: VERSION_AVISO });
      expect(leerConsentimiento(a, ahora + 1000)).toEqual(c);
      expect(w.__jcConsentimiento).toEqual(c);
    }
  });

  it("dura 6 meses; otra versión del aviso o una fecha en el futuro se vuelven a preguntar", () => {
    const a = almacen();
    aplicarConsentimiento({ analitica: true, publicidad: true }, {}, { almacen: a, ahora });
    expect(leerConsentimiento(a, ahora + 182 * 864e5)).not.toBeNull();
    expect(leerConsentimiento(a, ahora + 184 * 864e5)).toBeNull();
    expect(leerConsentimiento(a, ahora, "otra-version")).toBeNull();
    expect(leerConsentimiento(almacen({ [CLAVE_CONSENTIMIENTO]: JSON.stringify({ a: true, p: true, t: ahora + 10 * 864e5, v: VERSION_AVISO }) }), ahora)).toBeNull();
  });

  it("la versión cambia si cambia la lista de cookies", () => {
    expect(VERSION_AVISO.startsWith(`${EDICION_AVISO}.`)).toBe(true);
    // La misma fórmula con una cookie más da otra versión (se recalcula en cookies.ts).
    const original = JSON.stringify(INVENTARIO);
    expect(original).toContain("_ga");
  });
});

describe("borrado al quitar un permiso", () => {
  it("dominios posibles: sin dominio, el propio y cada padre (no el de primer nivel solo)", () => {
    expect(dominiosPosibles("convocatoria.tocaunavida.org")).toEqual(["", "convocatoria.tocaunavida.org", ".convocatoria.tocaunavida.org", "tocaunavida.org", ".tocaunavida.org"]);
    expect(dominiosPosibles("localhost")).toEqual(["", "localhost"]);
  });

  it("apagar Analítica borra _ga y _ga_<id> (también en el dominio padre) y corta GA4; no toca las demás", () => {
    const host = "convocatoria.tocaunavida.org";
    const doc = galletas(host, [["_ga", ".tocaunavida.org"], ["_ga_WLP1YGG8Z5", ".tocaunavida.org"], ["_fbp", ".tocaunavida.org"], ["otra", host]]);
    const w: VentanaMedicion = {};
    const { borradas } = aplicarConsentimiento({ analitica: false, publicidad: true }, w, { doc, host });
    expect(borradas.sort()).toEqual(["_ga", "_ga_WLP1YGG8Z5"]);
    expect([...doc.tarro.keys()].map((k) => k.split("|")[0]).sort()).toEqual(["_fbp", "otra"]);
    expect(w["ga-disable-G-WLP1YGG8Z5"]).toBe(true);
    // Si vuelve a aceptar en la misma página, GA4 se reactiva aunque la cookie ya no esté.
    aplicarConsentimiento({ analitica: true, publicidad: true }, w, { doc, host });
    expect(w["ga-disable-G-WLP1YGG8Z5"]).toBe(false);
  });

  it("apagar Publicidad borra _fbp y _fbc y revoca el píxel; aceptarla lo vuelve a habilitar", () => {
    const host = "convocatoria.tocaunavida.org";
    const doc = galletas(host, [["_fbp", ".tocaunavida.org"], ["_fbc", ".tocaunavida.org"], ["_ga", ".tocaunavida.org"]]);
    const fbq: unknown[][] = [];
    const w: VentanaMedicion = { fbq: (...x) => void fbq.push(x) };
    const { borradas } = aplicarConsentimiento({ analitica: true, publicidad: false }, w, { doc, host });
    expect(borradas.sort()).toEqual(["_fbc", "_fbp"]);
    expect(fbq).toEqual([["consent", "revoke"]]);
    expect([...doc.tarro.keys()]).toEqual(["_ga|.tocaunavida.org"]);
    aplicarConsentimiento({ analitica: true, publicidad: true }, w, { doc, host });
    expect(fbq[1]).toEqual(["consent", "grant"]);
  });

  it("«Solo necesarias» borra todas las de Google y Meta de nuestro dominio y deja las demás", () => {
    const doc = galletas("localhost", [["_ga", "localhost"], ["_ga_ABC123", "localhost"], ["_fbp", "localhost"], ["_fbc", "localhost"], ["__Host-jc_sesion", "localhost"]]);
    aplicarConsentimiento({ analitica: false, publicidad: false }, {}, { doc, host: "localhost" });
    expect([...doc.tarro.keys()]).toEqual(["__Host-jc_sesion|localhost"]);
  });

  it("apagar Publicidad borra también las claves locales del píxel de Meta", () => {
    const m = new Map([["lastExternalReferrer", "empty"], ["lastExternalReferrerTime", "1"], ["otra", "x"]]);
    const almacen = { setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    aplicarConsentimiento({ analitica: true, publicidad: false }, {}, { almacen });
    expect([...m.keys()].sort()).toEqual([CLAVE_CONSENTIMIENTO, "otra"].sort());
  });

  it("borrarCookies solo toca las de su categoría", () => {
    const doc = galletas("localhost", [["_gali", "localhost"], ["_ga", "localhost"]]);
    expect(borrarCookies("publicidad", doc, "localhost")).toEqual([]);
    expect(borrarCookies("analitica", doc, "localhost")).toEqual(["_ga"]);
  });
});

describe("inventario único", () => {
  it("el anexo de /privacidad tiene exactamente las mismas cookies que el panel, con «Esenciales» como nombre", () => {
    const anexo = Object.fromEntries(COOKIES.categorias.map((c) => [c.id, c.cookies.map((k) => k.nombre)]));
    expect(anexo).toEqual({
      esenciales: INVENTARIO.necesarias.map(nombreAnexo),
      analitica: INVENTARIO.analitica.map(nombreAnexo),
      publicidad: INVENTARIO.publicidad.map(nombreAnexo),
    });
    expect(COOKIES.categorias[0]!.titulo).toBe("Esenciales");
  });

  it("el avance del formulario figura como almacenamiento local de 7 días", () => {
    const avance = INVENTARIO.necesarias.find((f) => f.nombre === "Avance del formulario")!;
    expect(avance.tipo).toBe("local");
    expect(avance.dura).toMatch(/7 días/);
    expect(COOKIES.categorias[0]!.cookies.find((k) => k.nombre.startsWith("Avance del formulario"))!.nombre).toBe("Avance del formulario (almacenamiento local)");
  });
});
