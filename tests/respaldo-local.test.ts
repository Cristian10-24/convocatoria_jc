// Copias en una carpeta del equipo: se restauran, no escriben en la base, borran solo lo vencido y fallan a la vista.
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { descifrar } from "@/modules/respaldo/cifrado";
import { copiarEnCarpeta, puedeEscribir } from "@/modules/respaldo/local";
import { restaurar } from "@/modules/respaldo/volcado";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 3072 });
const clave = publicKey.export({ type: "spki", format: "der" }).toString("base64");
let mongo: MongoMemoryServer;
let cliente: MongoClient;
let db: Db;
let carpeta: string;

const ver = (sub: string) => readdirSync(path.join(carpeta, sub)).sort();
const hora = (h: number) => new Date(Date.UTC(2026, 11, 22, 12 + h));

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  cliente = await new MongoClient(mongo.getUri()).connect();
});
beforeEach(async () => {
  db = cliente.db("local_origen");
  await db.dropDatabase();
  await db.collection("insc_inscripciones").insertMany(Array.from({ length: 100 }, (_, i) => ({ n: i, creadoEn: new Date() })));
  carpeta = mkdtempSync(path.join(tmpdir(), "Copias ñ "));
});
afterAll(async () => {
  await cliente?.close();
  await mongo?.stop();
});

describe("copia en una carpeta", () => {
  it("se restaura completa y no crea nada en la base", async () => {
    const r = await copiarEnCarpeta(db, carpeta, clave, hora(0));
    expect(ver("diarias")).toEqual(["2026-12-22.jcresp"]);
    const nueva = cliente.db("local_restaurada");
    expect(await restaurar(descifrar(readFileSync(path.join(carpeta, r.nombre)), privateKey), nueva)).toEqual({ insc_inscripciones: 100 });
    expect((await db.listCollections().toArray()).map((c) => c.name)).toEqual(["insc_inscripciones"]);
  });

  it("borra las vencidas, deja siempre tres y no toca otros archivos", async () => {
    for (let h = 0; h < 5; h++) await copiarEnCarpeta(db, carpeta, clave, hora(h));
    const dir = path.join(carpeta, "frecuentes");
    writeFileSync(path.join(dir, "ajeno.txt"), "x");
    for (const n of readdirSync(dir)) utimesSync(path.join(dir, n), hora(0), hora(0));
    await copiarEnCarpeta(db, carpeta, clave, hora(72));
    expect(ver("frecuentes").filter((n) => n.endsWith(".jcresp"))).toHaveLength(3);
    expect(ver("frecuentes")).toContain("ajeno.txt");
    expect(ver("diarias")).toHaveLength(2);
  });

  it("si hay muchas menos inscripciones, avisa y no borra copias", async () => {
    for (let h = 0; h < 4; h++) await copiarEnCarpeta(db, carpeta, clave, hora(h));
    const dir = path.join(carpeta, "frecuentes");
    for (const n of readdirSync(dir)) utimesSync(path.join(dir, n), hora(0), hora(0));
    await db.collection("insc_inscripciones").deleteMany({ n: { $gte: 50 } });
    expect((await copiarEnCarpeta(db, carpeta, clave, hora(72))).sospechosa).toContain("100");
    expect(ver("frecuentes")).toHaveLength(5);
  });

  it("falla si no existe la carpeta o la base no trae nada", async () => {
    await expect(copiarEnCarpeta(db, path.join(carpeta, "no-esta"), clave)).rejects.toThrow("Google Drive");
    await expect(copiarEnCarpeta(cliente.db("otra_vacia"), carpeta, clave)).rejects.toThrow("vacía");
    expect(readdirSync(carpeta)).toEqual([]);
  });
});

it("distingue un usuario de solo lectura de uno que puede escribir", async () => {
  const con = (acciones: string[]) => ({ command: async () => ({ authInfo: { authenticatedUserPrivileges: [{ actions: acciones }] } }) }) as unknown as Db;
  expect(await puedeEscribir(con(["find", "listCollections"]))).toBe(false);
  expect(await puedeEscribir(con(["find", "insert"]))).toBe(true);
});
