// API de conversiones de Meta: arma el evento sin datos personales, se desactiva sin token, nunca lanza, y desde la
// ruta solo sale para inscripciones nuevas con consentimiento, con el mismo event_id que el Pixel. Meta simulado
// (fetch reemplazado): nunca se llama a la API real. MongoDB en memoria.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { cuerpoConversion, enviarConversion, PIXEL_POR_DEFECTO, VERSION_GRAPH } from "@/shared/medicion/conversiones";
import { usarNotificador } from "@/shared/notificaciones/notificador";
import { POST } from "@/app/api/inscripciones/route";
import { cedulaUy, inscripcionUy } from "./inscripcion-datos";

const env = process.env as Record<string, string | undefined>;
let mongo: MongoMemoryServer;
let ip = 1;
let cedula = 5_200_000;

type Llamada = { url: string; cuerpo: { data: Array<Record<string, unknown>>; test_event_code?: string } };
function metaSimulado(respuesta: () => Promise<Response> = async () => new Response("{}", { status: 200 })) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    llamadas.push({ url, cuerpo: JSON.parse(init.body) });
    return respuesta();
  });
  return llamadas;
}

function configurar(extra: Record<string, string | undefined>) {
  for (const k of ["META_CAPI_TOKEN", "META_PIXEL_ID", "META_TEST_EVENT_CODE"]) delete env[k];
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) env[k] = v;
  reiniciarEntorno();
}

const base = { evento: "CompleteRegistration" as const, eventId: "0b0e6c1e-1111-4222-8333-944455556666", url: "https://convocatoria.tocaunavida.org/inscripcion/uruguay?utm_source=x", pais: "uy", sede: "paysandu", ahora: new Date("2026-12-10T12:00:00Z") };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_meta", CONVOCATORIA_ID: "jc-2027", NODE_ENV: "test", RATE_LIMIT_INSCRIPCION: "60" });
  env.CONVOCATORIA_CONFIG = JSON.stringify({ uy: { estado: "abierta" } });
  delete env.TURNSTILE_SECRET_KEY;
  // El correo de confirmación no interesa aquí: desactivado.
  usarNotificador({ activo: false, enviar: async () => ({ ok: false, desactivado: true, error: "off" }) });
  reiniciarEntorno();
});

afterEach(async () => {
  await esperarSegundoPlano();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(async () => {
  usarNotificador(undefined);
  configurar({});
  await cerrarDb();
  await mongo?.stop();
});

describe("evento para Meta", () => {
  it("solo IP, navegador, _fbp/_fbc, país y sede; la URL sin consulta", () => {
    const e = cuerpoConversion({ ...base, ip: "190.64.1.2", userAgent: "Mozilla/5.0", fbp: "fb.1.1765000000000.123456789", fbc: "fb.1.1765000000000.AbC_123" });
    expect(e).toEqual({
      event_name: "CompleteRegistration",
      event_time: 1796904000,
      event_id: base.eventId,
      action_source: "website",
      event_source_url: "https://convocatoria.tocaunavida.org/inscripcion/uruguay",
      user_data: { client_ip_address: "190.64.1.2", client_user_agent: "Mozilla/5.0", fbp: "fb.1.1765000000000.123456789", fbc: "fb.1.1765000000000.AbC_123" },
      custom_data: { pais: "uy", sede: "paysandu" },
    });
  });

  it("sin cookie _fbc arma fbc con el fbclid; descarta valores con formato inválido", () => {
    const e = cuerpoConversion({ ...base, userAgent: "UA", fbclid: "IwAR0abc-XYZ", fbp: "no-es-fbp", ip: "local" });
    expect(e.user_data).toEqual({ client_user_agent: "UA", fbc: "fb.1.1796904000000.IwAR0abc-XYZ" });
  });
});

describe("envío a la API de conversiones", () => {
  it("sin META_CAPI_TOKEN no llama a Meta", async () => {
    configurar({});
    const llamadas = metaSimulado();
    expect(await enviarConversion({ ...base, userAgent: "UA" })).toEqual({ ok: false, motivo: "desactivada" });
    expect(llamadas).toHaveLength(0);
  });

  it("con token llama al Pixel de la convocatoria; con código de prueba va al modo Probar eventos", async () => {
    configurar({ META_CAPI_TOKEN: "token-secreto-de-prueba", META_TEST_EVENT_CODE: "TEST123" });
    const llamadas = metaSimulado();
    expect(await enviarConversion({ ...base, userAgent: "UA" })).toEqual({ ok: true });
    expect(llamadas[0]!.url).toBe(`https://graph.facebook.com/${VERSION_GRAPH}/${PIXEL_POR_DEFECTO}/events?access_token=token-secreto-de-prueba`);
    expect(llamadas[0]!.cuerpo.test_event_code).toBe("TEST123");
    expect(llamadas[0]!.cuerpo.data[0]).toMatchObject({ event_name: "CompleteRegistration", event_id: base.eventId });
  });

  it("si Meta falla o no responde, no lanza y el log no muestra el token", async () => {
    configurar({ META_CAPI_TOKEN: "token-secreto-de-prueba" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    metaSimulado(async () => new Response(JSON.stringify({ error: { type: "OAuthException", code: 190 } }), { status: 400 }));
    expect(await enviarConversion({ ...base, userAgent: "UA" })).toMatchObject({ ok: false, motivo: "error", detalle: "400 OAuthException 190" });
    metaSimulado(async () => {
      throw new Error("red caída");
    });
    expect(await enviarConversion({ ...base, userAgent: "UA" })).toMatchObject({ ok: false, motivo: "error" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("token-secreto");
  });
});

describe("desde POST /api/inscripciones", () => {
  async function inscribir(extra: Record<string, unknown> = {}, idempotencia = randomUUID()) {
    const req = new Request("http://localhost/api/inscripciones", {
      method: "POST",
      body: JSON.stringify({ pais: "uy", datos: inscripcionUy({ documento: cedulaUy(cedula++) }), sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia, origen: { fbclid: "IwAR0xyz" }, ...extra }),
      headers: {
        host: "localhost", origin: "http://localhost", "content-type": "application/json", "user-agent": "Mozilla/5.0 (prueba)",
        "x-real-ip": `10.88.0.${ip++ % 250}`, cookie: "_fbp=fb.1.1765000000000.987654321; otra=1",
      },
    });
    const res = await POST(req);
    await esperarSegundoPlano();
    return { status: res.status, idempotencia };
  }

  it("inscripción nueva con consentimiento: CompleteRegistration con el event_id del Pixel, país, sede y _fbp", async () => {
    configurar({ META_CAPI_TOKEN: "token-de-prueba" });
    const llamadas = metaSimulado();
    const r = await inscribir({ consentimiento: "aceptado" });
    expect(r.status).toBe(201);
    expect(llamadas).toHaveLength(1);
    const e = llamadas[0]!.cuerpo.data[0]!;
    expect(e).toMatchObject({ event_name: "CompleteRegistration", event_id: r.idempotencia, custom_data: { pais: "uy", sede: "paysandu" } });
    expect(e.user_data).toMatchObject({ client_user_agent: "Mozilla/5.0 (prueba)", fbp: "fb.1.1765000000000.987654321" });
    // Nada del formulario: ni nombre, ni correo, ni documento, ni teléfono.
    for (const dato of ["María", "Pérez", "gmail", "091", "Artigas"]) expect(JSON.stringify(llamadas[0]!.cuerpo)).not.toContain(dato);
  });

  it("si Meta falla, la inscripción igual se guarda y responde 201", async () => {
    configurar({ META_CAPI_TOKEN: "token-de-prueba" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    metaSimulado(async () => {
      throw new Error("timeout");
    });
    const r = await inscribir({ consentimiento: "aceptado" });
    expect(r.status).toBe(201);
    expect(await (await getDb()).collection("insc_inscripciones").countDocuments({ idempotencia: r.idempotencia })).toBe(1);
  });

  it("sin consentimiento, sin token o en un reintento del mismo envío no se envía nada", async () => {
    configurar({ META_CAPI_TOKEN: "token-de-prueba" });
    let llamadas = metaSimulado();
    expect((await inscribir({ consentimiento: "rechazado" })).status).toBe(201);
    expect((await inscribir()).status).toBe(201);
    expect(llamadas).toHaveLength(0);

    const idem = randomUUID();
    const datos = inscripcionUy({ documento: cedulaUy(cedula++) });
    const enviar = async () => {
      const res = await POST(new Request("http://localhost/api/inscripciones", {
        method: "POST",
        body: JSON.stringify({ pais: "uy", datos, sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia: idem, consentimiento: "aceptado" }),
        headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", "user-agent": "UA", "x-real-ip": `10.88.1.${ip++ % 250}` },
      }));
      await esperarSegundoPlano();
      return res.status;
    };
    expect(await enviar()).toBe(201);
    expect(await enviar()).toBe(200);
    expect(llamadas).toHaveLength(1);

    configurar({});
    llamadas = metaSimulado();
    expect((await inscribir({ consentimiento: "aceptado" })).status).toBe(201);
    expect(llamadas).toHaveLength(0);
  });
});
