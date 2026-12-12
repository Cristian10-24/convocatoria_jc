// Medición (GTM + Consent Mode): lista blanca de parámetros, consentimiento por defecto denegado, sin ID de GTM no
// se carga nada, en /admin no corre nada y los clics marcados con data-track se convierten en eventos.
import { afterEach, describe, expect, it } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { CLAVE_CONSENTIMIENTO, esIdGtm, limpiar, medir } from "@/shared/medicion/eventos";
import { idGtm, ScriptMedicion } from "@/shared/medicion/Medicion";
import { scriptInicial } from "@/shared/medicion/scriptInicial";
import { VERSION_AVISO } from "@/shared/medicion/cookies";

const env = process.env as Record<string, string | undefined>;

type Escucha = (e: { target: unknown }) => void;
/** Ejecuta el script inicial en un navegador simulado y devuelve el dataLayer y el escucha de clics. */
function correr(ruta: string, guardado?: unknown) {
  const datos = new Map<string, string>();
  if (guardado) datos.set(CLAVE_CONSENTIMIENTO, JSON.stringify(guardado));
  const scripts: string[] = [];
  let clic: Escucha | undefined;
  const esperas: number[] = [];
  const w: Record<string, unknown> = {
    addEventListener: () => {},
    removeEventListener: () => {},
    requestIdleCallback: (f: () => void) => f(),
    // GTM se pide después de una espera: la prueba la ejecuta al instante y anota cuánto era.
    setTimeout: (f: () => void, ms: number) => {
      esperas.push(ms);
      f();
    },
  };
  const atributos: Record<string, string> = {};
  const d = {
    readyState: "complete",
    documentElement: { setAttribute: (k: string, v: string) => (atributos[k] = v) },
    head: { appendChild: (s: { src: string }) => scripts.push(s.src) },
    createElement: () => ({}),
    addEventListener: (_: string, f: Escucha) => (clic = f),
  };
  const localStorage = { getItem: (k: string) => datos.get(k) ?? null };
  new Function("window", "document", "location", "localStorage", scriptInicial("GTM-ABC1234"))(w, d, { pathname: ruta }, localStorage);
  const dl = (w.dataLayer as unknown[] | undefined) ?? [];
  return { w, dl, scripts, clic, esperas, atributos, eventos: dl.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && "event" in x) };
}
const consentimientos = (dl: unknown[]) => dl.filter((x) => (x as IArguments)[0] === "consent").map((x) => [(x as IArguments)[1], (x as IArguments)[2]]);

afterEach(() => {
  delete env.NEXT_PUBLIC_GTM_ID;
  reiniciarEntorno();
  delete (globalThis as { window?: unknown }).window;
});

describe("lista blanca de parámetros", () => {
  it("descarta todo lo que no está en la lista (nombre, correo, documento…) y recorta", () => {
    const fuera = limpiar({ pais: "uy", radicado: "JC27-UY-ABCDEFGH", ...({ correo: "a@b.com", nombres: "Ana", documento: "123" } as object), ubicacion: "x".repeat(99) });
    expect(Object.keys(fuera).sort()).toEqual(["pais", "radicado", "ubicacion"]);
    expect(String(fuera.ubicacion)).toHaveLength(40);
  });

  it("medir() no hace nada sin el script inicial (sin GTM)", () => {
    const w = { dataLayer: [] as unknown[] };
    (globalThis as { window?: unknown }).window = w;
    medir("paso_visto", { pais: "uy" });
    expect(w.dataLayer).toEqual([]);
    (w as { __jcMedicion?: boolean }).__jcMedicion = true;
    medir("paso_visto", { pais: "uy", ...({ correo: "a@b.com" } as object) });
    expect(w.dataLayer).toEqual([{ event: "paso_visto", pais: "uy" }]);
  });
});

describe("ID de GTM", () => {
  it("sin variable o con un valor inválido no se carga nada", () => {
    expect(idGtm()).toBeUndefined();
    expect(ScriptMedicion()).toBeNull();
    env.NEXT_PUBLIC_GTM_ID = "G-123456";
    reiniciarEntorno();
    expect(idGtm()).toBeUndefined();
    expect(esIdGtm("GTM-<script>")).toBe(false);
  });

  it("con un ID válido se dibuja el script", () => {
    env.NEXT_PUBLIC_GTM_ID = "GTM-ABC1234";
    reiniciarEntorno();
    expect(idGtm()).toBe("GTM-ABC1234");
    expect(ScriptMedicion()).not.toBeNull();
  });
});

describe("script inicial", () => {
  it("consentimiento denegado por defecto, página vista con país y tipo, y GTM después de la carga", () => {
    const { dl, eventos, scripts, esperas } = correr("/uruguay");
    expect(esperas).toContain(4000);
    expect(consentimientos(dl)[0]).toEqual(["default", expect.objectContaining({ ad_storage: "denied", analytics_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" })]);
    expect(consentimientos(dl)).toHaveLength(1);
    expect(eventos).toContainEqual({ event: "pagina_vista", pais: "uy", tipo_pagina: "pais" });
    expect(eventos).toContainEqual({ event: "view_content", pais: "uy" });
    expect(scripts).toEqual(["https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234"]);
  });

  it("consentimiento por categorías: se activa solo lo elegido; rechazar todo deja todo denegado", () => {
    expect(consentimientos(correr("/", { a: true, p: true, t: Date.now(), v: VERSION_AVISO }).dl)[1]).toEqual(["update", expect.objectContaining({ analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" })]);
    expect(consentimientos(correr("/", { a: true, p: false, t: Date.now(), v: VERSION_AVISO }).dl)[1]).toEqual(["update", expect.objectContaining({ analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied" })]);
    expect(consentimientos(correr("/", { a: false, p: true, t: Date.now(), v: VERSION_AVISO }).dl)[1]).toEqual(["update", expect.objectContaining({ analytics_storage: "denied", ad_storage: "granted" })]);
    const nada = correr("/", { a: false, p: false, t: Date.now(), v: VERSION_AVISO });
    expect(consentimientos(nada.dl)).toHaveLength(1);
    expect(nada.w.__jcConsentimiento).toEqual({ analitica: false, publicidad: false });
  });

  it("la elección dura 6 meses; la de otro formato o de otra versión del aviso se vuelve a preguntar", () => {
    const vieja = correr("/", { a: true, p: true, t: Date.now() - 190 * 864e5, v: VERSION_AVISO });
    expect(consentimientos(vieja.dl)).toHaveLength(1);
    expect(vieja.w.__jcConsentimiento).toBeNull();
    const v1 = correr("/", { v: "aceptado", t: Date.now() });
    expect(consentimientos(v1.dl)).toHaveLength(1);
    expect(v1.w.__jcConsentimiento).toBeNull();
    // Elección sin versión (aviso anterior) o de otra versión del aviso: se vuelve a preguntar.
    for (const g of [{ a: true, p: true, t: Date.now() }, { a: true, p: true, t: Date.now(), v: "2026-1.abc" }]) {
      const otra = correr("/", g);
      expect(consentimientos(otra.dl)).toHaveLength(1);
      expect(otra.w.__jcConsentimiento).toBeNull();
    }
  });

  it("en las páginas del formulario GTM carga de inmediato, sin esperar", () => {
    const f = correr("/inscripcion/uruguay");
    expect(f.scripts).toHaveLength(1);
    expect(f.esperas).not.toContain(4000);
    expect(f.atributos["data-jc-pagina"]).toBe("formulario");
    expect(correr("/inscripcion").esperas).not.toContain(4000);
  });

  it("país y tipo de página según la ruta", () => {
    const tipo = (r: string) => correr(r).eventos.find((e) => e.event === "pagina_vista");
    expect(tipo("/")).toMatchObject({ pais: "sin_definir", tipo_pagina: "principal" });
    expect(tipo("/inscripcion")).toMatchObject({ pais: "sin_definir", tipo_pagina: "selector_pais" });
    expect(tipo("/inscripcion/colombia")).toMatchObject({ pais: "co", tipo_pagina: "formulario" });
    expect(tipo("/privacidad")).toMatchObject({ tipo_pagina: "legal" });
  });

  it("en el panel no corre nada", () => {
    const { w, dl, scripts } = correr("/admin/inscritos");
    expect(dl).toEqual([]);
    expect(scripts).toEqual([]);
    expect(w.__jcMedicion).toBeUndefined();
  });

  it("los clics en elementos con data-track se vuelven eventos con parámetros permitidos", () => {
    const { clic, dl } = correr("/uruguay");
    const el = (attrs: Record<string, string>, extra: object = {}) => {
      const e = { getAttribute: (k: string) => attrs[k] ?? null, ...extra };
      return { closest: () => e };
    };
    clic!({ target: el({ "data-track": "cta_inscribirme", "data-ubicacion": "hero_slide_1", "data-pais": "uy", "data-correo": "a@b.com" }) });
    clic!({ target: el({ "data-track": "requisito_marcado", "data-requisito": "computador" }, { type: "checkbox", checked: true }) });
    clic!({ target: el({ "data-track": "evento_inventado" }) });
    const eventos = dl.filter((x) => (x as { event?: string }).event?.startsWith("cta_") || (x as { event?: string }).event === "requisito_marcado" || (x as { event?: string }).event === "evento_inventado");
    expect(eventos).toEqual([
      { event: "cta_inscribirme", ubicacion: "hero_slide_1", pais: "uy" },
      { event: "requisito_marcado", requisito: "computador", pais: "uy", marcado: "true" },
    ]);
  });
});
