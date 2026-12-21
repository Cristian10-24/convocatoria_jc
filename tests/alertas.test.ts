// Alertas al equipo y revisión de salud: una caída manda un solo correo, sin datos personales, aunque la base no responda.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { avisar, destinatariosAlertas, olvidarAlertas } from "@/shared/alertas/avisar";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { olvidarSalud } from "@/shared/http/salud";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { usarNotificador, type Correo } from "@/shared/notificaciones/notificador";
import * as repositorio from "@/modules/inscripcion/repository";
import { POST } from "@/app/api/inscripciones/route";
import { GET as salud } from "@/app/api/salud/route";
import { cedulaUy, inscripcionUy } from "./inscripcion-datos";

const env = process.env as Record<string, string | undefined>;
let mongo: MongoMemoryServer;
let uri: string;
let avisos: Correo[];

const enviar = (datos: Record<string, unknown>) =>
  POST(new Request("http://localhost/api/inscripciones", {
    method: "POST", body: JSON.stringify({ pais: "uy", datos, idempotencia: randomUUID() }),
    headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", "x-real-ip": "10.60.0.1" },
  }));

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  uri = mongo.getUri();
});
beforeEach(async () => {
  Object.assign(env, { NODE_ENV: "test", MONGODB_URI: uri, MONGODB_DB: "pruebas_alertas", CONVOCATORIA_CONFIG: '{"uy":{"estado":"abierta"}}', ALERTAS_CORREO: "uno@example.org, dos@example.org" });
  delete env.TURNSTILE_SECRET_KEY;
  reiniciarEntorno();
  olvidarAlertas();
  olvidarSalud();
  avisos = [];
  usarNotificador({ activo: true, enviar: async (c) => { avisos.push(c); return { ok: true, messageId: "m" }; } });
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await (await getDb()).dropDatabase();
});
afterAll(async () => {
  usarNotificador(undefined);
  await cerrarDb();
  await mongo?.stop();
});

describe("avisar", () => {
  it("llega a cada destinatario una vez y se puede repetir al pasar el plazo", async () => {
    const t = Date.now();
    expect(await avisar("inscripcion_error", "MongoNetworkError", t)).toBe("enviada");
    expect(avisos.map((a) => a.para)).toEqual(["uno@example.org", "dos@example.org"]);
    expect(await avisar("inscripcion_error", "", t + 60_000)).toBe("repetida");
    olvidarAlertas(); // otra instancia de la función: decide la base
    expect(await avisar("inscripcion_error", "", t + 60_000)).toBe("repetida");
    olvidarAlertas();
    expect(await avisar("inscripcion_error", "", t + 16 * 60_000)).toBe("enviada");
    expect(await avisar("correo_fallido", "", t + 60_000)).toBe("enviada");
  });

  it("muchas a la vez mandan un solo aviso", async () => {
    const r = await Promise.all(Array.from({ length: 50 }, () => avisar("inscripcion_error")));
    expect(r.filter((x) => x === "enviada")).toHaveLength(1);
  });

  it("sin destinatarios o con correos mal escritos no envía", async () => {
    env.ALERTAS_CORREO = "no-es-correo, ,otro@"; reiniciarEntorno();
    expect(destinatariosAlertas()).toEqual([]);
    expect(await avisar("inscripcion_error")).toBe("sin_destino");
  });

  it("si la base está caída, avisa igual", async () => {
    env.MONGODB_URI = "mongodb://127.0.0.1:1/"; reiniciarEntorno();
    expect(await avisar("inscripcion_error")).toBe("enviada");
    expect(await avisar("inscripcion_error")).toBe("repetida");
  });
});

describe("una falla al guardar inscripciones", () => {
  it("responde 500 y avisa una vez, sin datos de la persona", async () => {
    vi.spyOn(repositorio, "insertar").mockRejectedValue(new Error("falló con correo persona@gmail.com"));
    const datos = inscripcionUy({ documento: cedulaUy(4_500_000) });
    for (let i = 0; i < 3; i++) expect((await enviar(datos)).status).toBe(500);
    await esperarSegundoPlano();
    expect(avisos).toHaveLength(2); // un aviso, dos destinatarios
    const todo = JSON.stringify(avisos);
    for (const v of [datos.documento, datos.correo, datos.nombres, "persona@gmail.com"]) expect(todo).not.toContain(String(v));
  });
});

describe("GET /api/salud", () => {
  it("200 con la base disponible y 503 sin ella, sin detalles", async () => {
    const bien = await salud();
    expect([bien.status, await bien.json()]).toEqual([200, { ok: true }]);
    olvidarSalud();
    env.MONGODB_URI = "mongodb://127.0.0.1:1/"; reiniciarEntorno();
    const mal = await salud();
    expect([mal.status, await mal.json()]).toEqual([503, { ok: false }]);
  });

  it("503 en producción si falta una variable sin la que no entra ninguna inscripción", async () => {
    env.NODE_ENV = "production"; reiniciarEntorno();
    expect((await salud()).status).toBe(503);
  });
});
