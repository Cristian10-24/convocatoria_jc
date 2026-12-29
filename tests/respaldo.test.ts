// Copias de seguridad contra un MongoDB en memoria: cifrado, restauración fiel, bloqueo, avisos y tarea programada.
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Double, Int32, Long, ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COL_ALERTAS, olvidarAlertas } from "@/shared/alertas/avisar";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { usarNotificador, type Correo } from "@/shared/notificaciones/notificador";
import { cifrar, descifrar, leerClavePublica } from "@/modules/respaldo/cifrado";
import { usarDestino } from "@/modules/respaldo/destino";
import { COL_BLOQUEO, COL_EJECUCIONES } from "@/modules/respaldo/repository";
import { ejecutarRespaldo, respaldoAlDia } from "@/modules/respaldo/service";
import { restaurar } from "@/modules/respaldo/volcado";
import { GET as cron } from "@/app/api/cron/respaldo/route";
import { GET as saludRespaldo } from "@/app/api/salud/respaldo/route";

const env = process.env as Record<string, string | undefined>;
const par = () => generateKeyPairSync("rsa", { modulusLength: 3072 });
const CRON = "secreto-de-cron-para-pruebas-1234";
let mongo: MongoMemoryServer;
let privada: KeyObject;
let guardados: Map<string, Buffer>;
let avisos: Correo[];

const persona = (i: number) => ({
  _id: new ObjectId(), documento: `1234567${i}`, nombres: "Ñandú Pérez", creadoEn: new Date("2027-01-15T05:00:00.123Z"),
  entero: new Int32(5), largo: Long.fromString("9007199254740993"), decimal: new Double(3), poblaciones: ["a", "b"], acudiente: { nombres: "Ana" }, vacio: null,
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  const claves = par();
  privada = claves.privateKey;
  Object.assign(env, {
    NODE_ENV: "test", MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_respaldo", CRON_SECRET: CRON, ALERTAS_CORREO: "equipo@example.org",
    RESPALDO_CLAVE_PUBLICA: claves.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
  });
  reiniciarEntorno();
});
beforeEach(async () => {
  await (await getDb()).dropDatabase();
  globalThis._convIndices = undefined;
  olvidarAlertas();
  guardados = new Map();
  avisos = [];
  usarDestino({ guardar: async (n, c) => void guardados.set(n, c) });
  usarNotificador({ activo: true, enviar: async (c) => { avisos.push(c); return { ok: true, messageId: "m" }; } });
  vi.spyOn(console, "error").mockImplementation(() => {});
  await (await getDb()).collection("insc_inscripciones").insertMany(Array.from({ length: 1200 }, (_, i) => persona(i)));
  await (await getDb()).collection("auth_usuarios").insertOne({ usuario: "admin.prueba" });
  await (await getDb()).collection("rateLimits").insertOne({ count: 1 });
});
afterAll(async () => {
  usarDestino(undefined);
  usarNotificador(undefined);
  await cerrarDb();
  await mongo?.stop();
});

const primera = () => [...guardados.values()][0]!;

describe("copia y restauración", () => {
  it("lo restaurado es idéntico, con sus tipos, y no incluye las colecciones de control", async () => {
    const r = await ejecutarRespaldo();
    expect(r).toMatchObject({ ok: true, documentos: 1201 });
    const destino = (await getDb()).client.db("restaurada_ok");
    expect(await restaurar(descifrar(primera(), privada), destino)).toEqual({ auth_usuarios: 1, insc_inscripciones: 1200 });
    const leer = async (db: typeof destino) => db.collection("insc_inscripciones").find({}, { promoteValues: false, sort: { _id: 1 } }).toArray();
    expect(await leer(destino)).toEqual(await leer(await getDb()));
    await destino.dropDatabase();
  });

  it("el archivo no deja leer nada sin la clave privada correcta", async () => {
    await ejecutarRespaldo();
    const texto = primera().toString("latin1");
    for (const t of ["12345671", "Pérez", "insc_inscripciones", "admin.prueba"]) expect(texto).not.toContain(t);
    expect(() => descifrar(primera(), par().privateKey)).toThrow();
  });

  it("una copia alterada, cortada o ajena se rechaza", async () => {
    await ejecutarRespaldo();
    const bueno = primera();
    for (const en of [30, Math.floor(bueno.length / 2), bueno.length - 1]) {
      const malo = Buffer.from(bueno);
      malo[en]! ^= 1;
      expect(() => descifrar(malo, privada), `byte ${en}`).toThrow();
    }
    expect(() => descifrar(bueno.subarray(0, bueno.length - 100), privada)).toThrow();
    expect(() => descifrar(Buffer.from("otra cosa"), privada)).toThrow(/no es una copia/);
  });

  it("nunca restaura sobre una base con datos", async () => {
    await ejecutarRespaldo();
    await expect(restaurar(descifrar(primera(), privada), await getDb())).rejects.toThrow(/no está vacía/);
    expect(await (await getDb()).collection("insc_inscripciones").countDocuments()).toBe(1200);
  });

  it("si falla la lectura a mitad de camino, no se produce una copia a medias", async () => {
    async function* rota() { yield Buffer.from("algo"); throw new Error("se cortó"); }
    await expect(cifrar(rota(), leerClavePublica(env.RESPALDO_CLAVE_PUBLICA!))).rejects.toThrow("se cortó");
  });

  it("rechaza claves públicas débiles", () => {
    const debil = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ type: "spki", format: "der" }).toString("base64");
    expect(() => leerClavePublica(debil)).toThrow(/3072/);
  });
});

describe("ejecución", () => {
  it("la primera del día (Bogotá) va también a la carpeta diaria; las demás no", async () => {
    await ejecutarRespaldo(new Date("2027-02-16T03:00:00Z")); // 15 de febrero, 10 p. m. en Bogotá
    await ejecutarRespaldo(new Date("2027-02-16T03:30:00Z"));
    await ejecutarRespaldo(new Date("2027-02-16T05:00:00Z")); // 16 de febrero, medianoche
    const nombres = [...guardados.keys()];
    expect(nombres.filter((n) => n.startsWith("diarias/"))).toEqual(["diarias/2027-02-15.jcresp", "diarias/2027-02-16.jcresp"]);
    expect(nombres.filter((n) => n.startsWith("frecuentes/"))).toHaveLength(3);
  });

  it("dos a la vez: solo corre una; un bloqueo vencido no estorba", async () => {
    const r = await Promise.all([ejecutarRespaldo(), ejecutarRespaldo()]);
    expect(r.map((x) => (x.ok ? "ok" : x.motivo)).sort()).toEqual(["en_curso", "ok"]);
    await (await getDb()).collection<{ _id: string; hasta: Date }>(COL_BLOQUEO).insertOne({ _id: "copia", hasta: new Date(Date.now() - 1000) });
    expect((await ejecutarRespaldo()).ok).toBe(true);
  });

  it("si el destino falla, avisa una sola vez, lo registra y la siguiente puede correr", async () => {
    usarDestino({ guardar: async () => { throw Object.assign(new Error("clave secreta en el mensaje"), { name: "AccessDenied", $metadata: { httpStatusCode: 403 } }); } });
    expect(await ejecutarRespaldo()).toEqual({ ok: false, motivo: "error" });
    expect(await ejecutarRespaldo()).toEqual({ ok: false, motivo: "error" });
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.texto).toContain("AccessDenied (403)");
    expect(avisos[0]!.texto).not.toContain("clave secreta");
    expect(await (await getDb()).collection(COL_EJECUCIONES).countDocuments({ ok: false })).toBe(2);
    expect(await (await getDb()).collection(COL_ALERTAS).countDocuments()).toBe(1);
  });

  it("avisa si de una copia a otra desaparecen inscripciones", async () => {
    await ejecutarRespaldo(new Date(Date.now() - 1_800_000));
    await (await getDb()).collection("insc_inscripciones").deleteMany({ documento: /^12345671/ });
    await ejecutarRespaldo();
    expect(avisos.map((a) => a.asunto)).toEqual([expect.stringContaining("menos inscripciones")]);
  });

  it("retira las vencidas después de guardar, menos si faltan inscripciones; si no puede, la copia vale igual", async () => {
    const limpiar = vi.fn(async () => { throw new Error("sin permiso"); });
    usarDestino({ guardar: async () => {}, limpiar });
    expect((await ejecutarRespaldo(new Date(Date.now() - 1_800_000))).ok).toBe(true);
    expect(limpiar).toHaveBeenCalledTimes(1);
    await (await getDb()).collection("insc_inscripciones").deleteMany({ documento: /^12345671/ });
    expect((await ejecutarRespaldo()).ok).toBe(true);
    expect(limpiar).toHaveBeenCalledTimes(1);
  });

  it("sin destino o sin clave pública queda desactivada", async () => {
    usarDestino(undefined);
    expect(await ejecutarRespaldo()).toEqual({ ok: false, motivo: "desactivado" });
  });
});

describe("rutas", () => {
  const llamar = (authorization?: string) => cron(new Request("http://localhost/api/cron/respaldo", { headers: authorization ? { authorization } : {} }));

  it("la tarea solo corre con CRON_SECRET", async () => {
    for (const malo of [undefined, "Bearer ", "Bearer otro", CRON]) expect((await llamar(malo)).status).toBe(401);
    expect(guardados.size).toBe(0);
    expect((await llamar(`Bearer ${CRON}`)).status).toBe(200);
    delete env.CRON_SECRET; reiniciarEntorno();
    expect((await llamar("Bearer undefined")).status).toBe(401);
    env.CRON_SECRET = CRON; reiniciarEntorno();
  });

  it("el monitor ve 503 si no hay copia o la última es vieja", async () => {
    const estado = async () => (await saludRespaldo(new Request("http://localhost/api/salud/respaldo"))).status;
    expect(await estado()).toBe(503);
    await ejecutarRespaldo();
    expect(await estado()).toBe(200);
    expect(await respaldoAlDia(Date.now() + 76 * 60_000)).toBe(false);
  });
});
