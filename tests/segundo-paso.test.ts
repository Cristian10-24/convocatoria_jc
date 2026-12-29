// Segundo paso al entrar: códigos de la app (RFC 6238), ingreso en dos pasos, códigos de recuperación, límites, y lo que
// Administración puede exigir o quitar. MongoDB en memoria.
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as codigoApi } from "@/app/api/auth/codigo/route";
import { POST as segundoApi } from "@/app/api/auth/segundo/route";
import { POST as restablecer } from "@/app/api/auth/restablecer/route";
import { POST as quitarApi } from "@/app/api/admin/usuarios/[id]/segundo/route";
import { PUT as exigirApiRuta } from "@/app/api/admin/usuarios/segundo/route";
import { MAX_CODIGOS } from "@/modules/auth/config/acceso";
import { COL_AUDITORIA, COL_RESTABLECER, COL_USUARIOS } from "@/modules/auth/repository";
import { COL_AJUSTES, COL_SEGUNDO, type Segundo } from "@/modules/auth/segundo/almacen";
import { activarSegundo, ingresarConCodigo, prepararSegundo } from "@/modules/auth/segundo/service";
import { aBase32, cifrarClave, codigoDe, descifrarClave, nuevaClave, pasoDe, pasoQueCoincide, PERIODO_MS } from "@/modules/auth/segundo/totp";
import { crearUsuario, iniciarSesion, listarUsuarios, revocarSesiones, verificarSesion } from "@/modules/auth/service";
import { exigirApi } from "@/modules/auth/servidor";
import { createHash } from "node:crypto";

let mongo: MongoMemoryServer;
const env = process.env as Record<string, string | undefined>;
const CLAVE = "Clave-de-prueba-22";
let n = 1;
const ip = () => `10.60.${Math.floor(n / 250)}.${n++ % 250}`;

function peticion(url: string, cuerpo: unknown, cookie?: string, metodo = "POST") {
  return new Request(`http://localhost${url}`, {
    method: metodo, body: JSON.stringify(cuerpo),
    headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", "x-real-ip": ip(), ...(cookie ? { cookie } : {}) },
  });
}
const galleta = (res: Response, nombre: string) => new RegExp(`${nombre}=[^;]+`).exec(res.headers.getSetCookie().join("\n"))?.[0];
const de = (id: string) => ({ params: Promise.resolve({ id }) });

async function nuevo(rol: "admin" | "lector" = "lector") {
  const i = n++;
  const correo = `segundo.${i}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `segundo.${i}`, correo, nombre: "Persona Prueba", rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  return { correo, id: r.id.toHexString() };
}
const deBase32 = (s: string) => {
  const bits = [...s.replace(/ /g, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
};
/** Usuario con el segundo paso activo desde hace un rato (así el código de ahora todavía no se usó). */
async function conSegundo(rol: "admin" | "lector" = "lector") {
  const u = await nuevo(rol);
  const antes = Date.now() - 10 * PERIODO_MS;
  const p = await prepararSegundo(u.id, CLAVE, { ip: ip(), ahora: antes });
  if (!p.ok) throw new Error(p.error);
  const clave = deBase32(p.clave);
  const a = await activarSegundo(u.id, codigoDe(clave, pasoDe(antes)), { ip: ip(), ahora: antes });
  if (!a.ok) throw new Error(a.error);
  return { ...u, clave, codigos: a.codigos, ahora: () => codigoDe(clave, pasoDe(Date.now())) };
}
async function pase(correo: string) {
  const r = await iniciarSesion({ usuario: correo, clave: CLAVE }, { ip: ip() });
  if (!r.ok || !("pase" in r)) throw new Error("se esperaba un pase");
  return r.pase;
}
async function sesionDe(correo: string) {
  const r = await iniciarSesion({ usuario: correo, clave: CLAVE }, { ip: ip() });
  if (!r.ok || !("token" in r)) throw new Error("se esperaba una sesión");
  return `jc_sesion=${r.token}`;
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_segundo", NODE_ENV: "test", SESSION_SECRET: "secreto-de-pruebas-de-al-menos-32-caracteres" });
  reiniciarEntorno();
});
afterAll(async () => {
  await cerrarDb();
  await mongo?.stop();
});
beforeEach(async () => {
  const db = await getDb();
  await Promise.all([COL_AJUSTES, "rateLimits"].map((c) => db.collection(c).deleteMany({})));
});

describe("códigos de la app", () => {
  it("coinciden con los ejemplos del RFC 6238", () => {
    const clave = Buffer.from("12345678901234567890");
    for (const [seg, codigo] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const)
      expect(codigoDe(clave, pasoDe(seg * 1000))).toBe(codigo);
    expect(aBase32(clave)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });
  it("acepta un periodo de diferencia y ninguno más", () => {
    const clave = nuevaClave(), ahora = 1_800_000_000_000, p = pasoDe(ahora);
    expect([-2, -1, 0, 1, 2].map((d) => pasoQueCoincide(clave, codigoDe(clave, p + d), ahora) === p + d)).toEqual([false, true, true, true, false]);
  });
  it("la clave cifrada solo se abre con su usuario y sin alterar", () => {
    const clave = nuevaClave(), t = cifrarClave(clave, "a".repeat(24));
    expect(descifrarClave(t, "a".repeat(24))).toEqual(clave);
    expect(descifrarClave(t, "b".repeat(24))).toBeNull();
    expect(descifrarClave(t.slice(0, -2) + (t.endsWith("AA") ? "BB" : "AA"), "a".repeat(24))).toBeNull();
  });
});

describe("activarlo", () => {
  it("pide la contraseña, cierra las demás sesiones y no guarda nada legible", async () => {
    const u = await nuevo();
    const sesion = await sesionDe(u.correo), otra = await sesionDe(u.correo);
    expect((await segundoApi(peticion("/api/auth/segundo", { accion: "preparar", clave: "otra" }, sesion))).status).toBe(400);
    const p = (await (await segundoApi(peticion("/api/auth/segundo", { accion: "preparar", clave: CLAVE }, sesion))).json()) as { clave: string; qr: { lado: number; trazo: string } };
    expect(p.qr.lado).toBeGreaterThan(20);
    // Sin confirmar un código, se sigue entrando igual.
    await sesionDe(u.correo);
    expect((await segundoApi(peticion("/api/auth/segundo", { accion: "activar", codigo: "000000" }, sesion))).status).toBe(400);
    const res = await segundoApi(peticion("/api/auth/segundo", { accion: "activar", codigo: codigoDe(deBase32(p.clave), pasoDe(Date.now())) }, sesion));
    const cuerpo = (await res.json()) as { codigos: string[]; token?: string };
    expect(cuerpo.codigos).toHaveLength(10);
    expect(cuerpo.token).toBeUndefined();
    expect(await verificarSesion(otra.split("=")[1])).toBeNull();
    expect(await verificarSesion(galleta(res, "jc_sesion")!.split("=")[1])).toMatchObject({ id: u.id, segundoPaso: true });
    const guardado = JSON.stringify(await (await getDb()).collection<Segundo>(COL_SEGUNDO).findOne({ _id: new ObjectId(u.id) }));
    for (const secreto of [p.clave.replace(/ /g, ""), ...cuerpo.codigos, ...cuerpo.codigos.map((c) => c.replace(/-/g, ""))]) expect(guardado).not.toContain(secreto);
    expect(JSON.stringify(await listarUsuarios())).not.toContain("v1.");
  });
  it("la clave por confirmar vence, y no se prepara otra si ya está activo", async () => {
    const u = await nuevo(), t = Date.now();
    const p = await prepararSegundo(u.id, CLAVE, { ip: ip(), ahora: t });
    if (!p.ok) throw new Error();
    const tarde = t + 16 * 60_000;
    expect(await activarSegundo(u.id, codigoDe(deBase32(p.clave), pasoDe(tarde)), { ip: ip(), ahora: tarde })).toEqual({ ok: false, error: "vencido" });
    const s = await conSegundo();
    expect(await prepararSegundo(s.id, CLAVE, { ip: ip() })).toEqual({ ok: false, error: "activo" });
  });
});

describe("entrar", () => {
  it("la contraseña sola no abre la sesión; con el código, sí", async () => {
    const u = await conSegundo();
    const r1 = await login(peticion("/api/auth/login", { usuario: u.correo, clave: CLAVE }));
    expect(await r1.json()).toEqual({ ok: true, destino: "/admin/codigo" });
    expect(galleta(r1, "jc_sesion")).toBeUndefined();
    const cookie = galleta(r1, "jc_paso")!;
    // El pase no sirve como sesión.
    expect(await verificarSesion(cookie.split("=")[1])).toBeNull();
    expect((await codigoApi(peticion("/api/auth/codigo", { codigo: "12 34" }, cookie))).status).toBe(401);
    const c = u.ahora();
    const r2 = await codigoApi(peticion("/api/auth/codigo", { codigo: `${c.slice(0, 3)} ${c.slice(3)}` }, cookie));
    expect(await r2.json()).toEqual({ ok: true, destino: "/admin" });
    expect(await verificarSesion(galleta(r2, "jc_sesion")!.split("=")[1])).toMatchObject({ id: u.id });
    // El mismo código no sirve dos veces.
    expect((await codigoApi(peticion("/api/auth/codigo", { codigo: c }, cookie))).status).toBe(401);
  });
  it("de dos ingresos a la vez con el mismo código entra uno", async () => {
    const u = await conSegundo(), p = await pase(u.correo), c = u.ahora();
    const r = await Promise.all([1, 2, 3].map(() => ingresarConCodigo(p, c, { ip: ip() })));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });
  it("el pase vence, se anula al cerrar las sesiones y no se puede falsificar", async () => {
    const u = await conSegundo(), p = await pase(u.correo);
    expect(await ingresarConCodigo(p, u.codigos[0]!, { ip: ip(), ahora: Date.now() + 6 * 60_000 })).toEqual({ ok: false, error: "pase" });
    expect(await ingresarConCodigo(p.replace(/.$/, (x) => (x === "A" ? "B" : "A")).replace(/^./, "e") + "x", u.codigos[0]!, { ip: ip() })).toEqual({ ok: false, error: "pase" });
    expect(await ingresarConCodigo(undefined, u.codigos[0]!, { ip: ip() })).toEqual({ ok: false, error: "pase" });
    await revocarSesiones(u.id, "pruebas");
    expect(await ingresarConCodigo(p, u.codigos[0]!, { ip: ip() })).toEqual({ ok: false, error: "pase" });
  });
  it("frena a quien prueba códigos, también si los manda todos a la vez", async () => {
    const u = await conSegundo(), p = await pase(u.correo);
    const r = await Promise.all(Array.from({ length: 20 }, (_, i) => ingresarConCodigo(p, String(100000 + i), { ip: ip() })));
    expect(r.filter((x) => !x.ok && x.error === "limite").length).toBeGreaterThanOrEqual(20 - MAX_CODIGOS);
    expect(await ingresarConCodigo(p, u.ahora(), { ip: ip() })).toMatchObject({ ok: false, error: "limite" });
  });
  it("un código de recuperación entra una sola vez y lleva a «Mi cuenta»", async () => {
    const u = await conSegundo(), cookie = `jc_paso=${await pase(u.correo)}`;
    const r = await codigoApi(peticion("/api/auth/codigo", { codigo: u.codigos[3]!.toLowerCase().replace(/-/g, " ") }, cookie));
    expect(await r.json()).toEqual({ ok: true, destino: "/admin/cuenta" });
    expect((await codigoApi(peticion("/api/auth/codigo", { codigo: u.codigos[3] }, cookie))).status).toBe(401);
    // Los de otra persona no sirven.
    const otra = await conSegundo();
    expect((await codigoApi(peticion("/api/auth/codigo", { codigo: otra.codigos[0] }, cookie))).status).toBe(401);
  });
  it("si cambia SESSION_SECRET, la app deja de servir pero los códigos de recuperación no", async () => {
    const u = await conSegundo();
    env.SESSION_SECRET = "otro-secreto-de-pruebas-de-al-menos-32-letras";
    reiniciarEntorno();
    try {
      const p = await pase(u.correo);
      expect(await ingresarConCodigo(p, u.ahora(), { ip: ip() })).toEqual({ ok: false, error: "codigo" });
      expect(await ingresarConCodigo(p, u.codigos[0]!, { ip: ip() })).toMatchObject({ ok: true, quedan: 9 });
    } finally {
      env.SESSION_SECRET = "secreto-de-pruebas-de-al-menos-32-caracteres";
      reiniciarEntorno();
    }
  });
  it("el enlace para restablecer la contraseña no se salta el segundo paso", async () => {
    const u = await conSegundo(), token = "t".repeat(43);
    await (await getDb()).collection<{ _id: string }>(COL_RESTABLECER).insertOne({ _id: createHash("sha256").update(token).digest("base64url"), usuarioId: new ObjectId(u.id), creadoEn: new Date(), expiraEn: new Date(Date.now() + 60_000) } as never);
    const r = await restablecer(peticion("/api/auth/restablecer", { token, nueva: "Nueva-clave-segura-9", repetir: "Nueva-clave-segura-9" }));
    expect(await r.json()).toEqual({ ok: true, destino: "/admin/codigo" });
    expect(galleta(r, "jc_sesion")).toBeUndefined();
    expect((await codigoApi(peticion("/api/auth/codigo", { codigo: u.ahora() }, galleta(r, "jc_paso")))).status).toBe(200);
  });
});

describe("quitarlo y exigirlo", () => {
  it("la persona lo quita con contraseña y código", async () => {
    const u = await conSegundo();
    const r = await ingresarConCodigo(await pase(u.correo), u.codigos[0]!, { ip: ip() });
    if (!r.ok) throw new Error();
    const cookie = `jc_sesion=${r.token}`, pedir = (c: unknown) => segundoApi(peticion("/api/auth/segundo", c, cookie));
    expect((await pedir({ accion: "quitar", clave: "mala", codigo: u.codigos[1] })).status).toBe(400);
    expect((await pedir({ accion: "quitar", clave: CLAVE, codigo: "111111" })).status).toBe(400);
    const nuevos = (await (await pedir({ accion: "renovar", clave: CLAVE })).json()) as { codigos: string[] };
    expect((await pedir({ accion: "quitar", clave: CLAVE, codigo: u.codigos[1] })).status).toBe(400);
    expect((await pedir({ accion: "quitar", clave: CLAVE, codigo: nuevos.codigos[0] })).status).toBe(200);
    await sesionDe(u.correo);
    expect(await (await getDb()).collection(COL_SEGUNDO).countDocuments({ _id: new ObjectId(u.id) })).toBe(0);
  });
  it("obligatorio: quien no lo tiene solo puede activarlo", async () => {
    const admin = await conSegundo("admin"), otro = await nuevo("admin");
    const sinPaso = await sesionDe(otro.correo);
    const exigir = (c: string, v: boolean) => exigirApiRuta(peticion("/api/admin/usuarios/segundo", { exigir: v }, c, "PUT"));
    expect((await exigir(sinPaso, true)).status).toBe(409);
    const r = await ingresarConCodigo(await pase(admin.correo), admin.ahora(), { ip: ip() });
    if (!r.ok) throw new Error();
    const cookie = `jc_sesion=${r.token}`;
    expect((await exigir(cookie, true)).status).toBe(200);
    const a = await exigirApi(peticion("/api/x", {}, sinPaso));
    expect("error" in a && a.error.status).toBe(403);
    expect("usuario" in (await exigirApi(peticion("/api/x", {}, cookie)))).toBe(true);
    expect((await segundoApi(peticion("/api/auth/segundo", { accion: "preparar", clave: CLAVE }, sinPaso))).status).toBe(200);
    expect((await exigir(cookie, false)).status).toBe(200);
    expect("usuario" in (await exigirApi(peticion("/api/x", {}, sinPaso)))).toBe(true);
  });
  it("Administración se lo quita a otra persona, no a sí misma; los demás roles no pueden", async () => {
    const admin = await nuevo("admin"), u = await conSegundo(), lector = await nuevo();
    const cookie = await sesionDe(admin.correo);
    expect((await quitarApi(peticion("/x", {}, await sesionDe(lector.correo)), de(u.id))).status).toBe(403);
    expect((await quitarApi(peticion("/x", {}, cookie), de(admin.id))).status).toBe(409);
    expect((await quitarApi(peticion("/x", {}, cookie), de(u.id))).status).toBe(200);
    expect((await quitarApi(peticion("/x", {}, cookie), de(u.id))).status).toBe(404);
    await sesionDe(u.correo);
    const db = await getDb();
    expect(await db.collection(COL_USUARIOS).findOne({ _id: new ObjectId(u.id) })).toMatchObject({ segundoPaso: false });
    expect(await db.collection(COL_AUDITORIA).findOne({ accion: "segundo_quitado", usuarioId: new ObjectId(u.id) })).toMatchObject({ por: expect.stringMatching(/^segundo\./) });
  });
});
