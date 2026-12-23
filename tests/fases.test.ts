// Fases de la convocatoria: reglas para programar, mover y ampliar, permisos, conflictos y su efecto en la fase 1.
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as cambiar } from "@/app/api/admin/fases/route";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import { cambiarFases, vistaFases } from "@/modules/fases/service";
import { reiniciarEntorno } from "@/shared/config/env";
import { alCorrer, aplicar, estadoFase, FASES_INICIALES, plazoFase, porRevisar, puedeMover, rango, type AccionFase, type Fase } from "@/shared/config/fases";
import { COL_FASES, fechasDe, leerFases } from "@/shared/convocatoria/fases";
import { cerrarDb, getDb } from "@/shared/db/mongo";

const env = process.env as Record<string, string | undefined>;
const CLAVE = "Temporal-de-prueba-1", ANA = { id: "a".repeat(24), nombre: "Ana" };
const BOG = (local: string) => Date.parse(`${local}-05:00`);
const DIC = BOG("2026-12-23T10:00:00"), F2 = BOG("2027-02-20T10:00:00"), ENTRE = BOG("2027-03-06T10:00:00");
const INI = [...FASES_INICIALES];
const hecho = (fases: readonly Fase[], a: AccionFase, ahora = DIC) => { const r = aplicar(fases, a, ahora); if (!r.ok) throw new Error(r.mensaje); return r; };
const fallo = (fases: readonly Fase[], a: AccionFase, ahora = DIC) => { const r = aplicar(fases, a, ahora); if (r.ok) throw new Error("debía fallar"); return r; };
const de = (fases: readonly Fase[], id: string) => fases.find((f) => f.id === id)!;
const TALLER = { nombre: "Taller", tipo: "preguntas" as const, pasa: "Asistir.", activa: true };

describe("reglas de las fases", () => {
  it("el estado sale de las fechas, en hora de Bogotá y con el último día completo", () => {
    const f = de(INI, "f2");
    expect([BOG("2027-02-17T23:59:59"), BOG("2027-02-18T00:00:00"), BOG("2027-02-22T23:59:59"), BOG("2027-02-23T00:00:00")].map((t) => estadoFase(f, t))).toEqual(["programada", "en_curso", "en_curso", "terminada"]);
    expect(plazoFase(f)).toEqual({ abreEn: BOG("2027-02-18T00:00:00"), cierraEn: BOG("2027-02-23T00:00:00") });
    expect(estadoFase({ ...f, activa: false }, F2)).toBe("desactivada");
    expect(estadoFase({ activa: true }, F2)).toBe("sin_fechas");
    expect(rango(f)).toBe("18 feb – 22 feb 2027");
  });

  it("agrega donde se pide, con identificador propio, y revisa los datos", () => {
    const r = hecho(INI, { accion: "agregar", tras: "f3", fase: { ...TALLER, inicio: "2027-03-06", fin: "2027-03-07" } });
    expect(r.fases.map((f) => f.id)).toEqual(["f1", "f2", "f3", "f6", "f4", "f5"]);
    expect(hecho(INI, { accion: "agregar", tras: "f5", fase: TALLER }).fases.at(-1)).toMatchObject({ id: "f6" });
    const e = (x: object) => fallo(INI, { accion: "agregar", tras: "f5", fase: { ...TALLER, ...x } }).errores;
    expect(e({ nombre: " contratos " })).toHaveProperty("nombre");
    expect(e({ inicio: "2027-03-20" })).toHaveProperty("fin");
    expect(e({ inicio: "2027-03-20", fin: "2027-03-19" })).toHaveProperty("fin");
    expect(e({ inicio: "2026-12-23", fin: "2027-03-19" })).toHaveProperty("inicio");
    expect(e({ inicio: "2027-03-20", fin: "2072-03-21" })).toHaveProperty("fin");
    expect(e({ pasa: " " })).toHaveProperty("pasa");
  });

  it("la fase 1 y la 2 siempre tienen fechas, tipo, orden y están activas", () => {
    expect(fallo(INI, { accion: "editar", fase: { ...de(INI, "f1"), inicio: undefined, fin: undefined } }).errores).toHaveProperty("inicio");
    expect(fallo(INI, { accion: "editar", fase: { ...de(INI, "f2"), tipo: "entrevista" } }).mensaje).toContain("tipo");
    expect(fallo(INI, { accion: "activar", id: "f2", activa: false }).mensaje).toContain("desactivar");
    expect(puedeMover(INI, 0, 1, DIC)).toBe(false);
    expect(puedeMover(INI, 2, 3, DIC)).toBe(true);
    expect(fallo(INI, { accion: "mover", id: "f2", puesto: 0 }).mensaje).toContain("fase 1");
  });

  it("una fase que ya empezó solo se puede ampliar", () => {
    const f2 = de(INI, "f2");
    expect(fallo(INI, { accion: "editar", fase: { ...f2, nombre: "Otra" } }, F2).mensaje).toContain("ya empezó");
    expect(fallo(INI, { accion: "mover", id: "f3", puesto: 0 }, F2).mensaje).toContain("ya empezó");
    expect(fallo(INI, { accion: "agregar", tras: "", fase: TALLER }, F2).mensaje).toContain("después");
    for (const fin of ["2027-02-22", "2027-02-10"]) expect(fallo(INI, { accion: "ampliar", id: "f2", fin, correr: true }, F2).errores).toHaveProperty("fin");
    expect(fallo(INI, { accion: "ampliar", id: "f1", fin: "2027-02-25", correr: true }, F2).mensaje).toContain("ya comenzó");
    expect(fallo(INI, { accion: "ampliar", id: "f3", fin: "2027-03-09", correr: true }, F2).mensaje).toContain("todavía no empieza");
  });

  it("al ampliar mueve las siguientes los mismos días, solo si se cruzan y si se pide", () => {
    const con = hecho(INI, { accion: "ampliar", id: "f2", fin: "2027-02-25", correr: true }, F2).fases;
    expect(con.map(rango)).toEqual(["16 feb – 17 feb 2027", "18 feb – 25 feb 2027", "26 feb – 8 mar 2027", "11 mar – 13 mar 2027", "14 mar – 18 mar 2027"]);
    const sin = hecho(INI, { accion: "ampliar", id: "f2", fin: "2027-02-25", correr: false }, F2).fases;
    expect(rango(de(sin, "f3"))).toBe("23 feb – 5 mar 2027");
    expect(porRevisar(sin, [], F2)).toHaveLength(1);
    // Terminada y sin otra empezada: se reabre desde hoy, no hacia el pasado.
    expect(alCorrer(INI, "f3", "2027-03-07", ENTRE)).toEqual([]);
    expect(fallo(INI, { accion: "ampliar", id: "f3", fin: "2027-03-05", correr: true }, ENTRE).errores).toHaveProperty("fin");
    expect(estadoFase(de(hecho(INI, { accion: "ampliar", id: "f3", fin: "2027-03-06", correr: true }, ENTRE).fases, "f3"), ENTRE)).toBe("en_curso");
  });

  it("no reactiva una fase con fechas pasadas", () => {
    const L = hecho(INI, { accion: "activar", id: "f3", activa: false }).fases;
    expect(fallo(L, { accion: "activar", id: "f3", activa: true }, ENTRE).mensaje).toContain("ya pasaron");
    expect(de(hecho(L, { accion: "activar", id: "f3", activa: true }).fases, "f3").activa).toBe(true);
  });

  it("avisa cuando un país sigue recibiendo inscripciones al empezar la primera fase", () => {
    const con = (cierra?: string, prorroga?: string) => porRevisar(INI, [{ pais: "uy", programacion: { modo: "abierta", abre: "2026-12-01T08:00", cierra, prorroga } }], DIC);
    expect(con()[0]).toContain("Uruguay no tiene fecha de cierre");
    expect(con("2027-02-15T23:59", "2027-02-16T06:00")).toEqual([]);
    expect(con("2027-02-17T23:59")[0]).toContain("Uruguay termina el 17 feb");
  });
});

describe("guardar desde el panel", () => {
  let mongo: MongoMemoryServer, n = 0;
  const cabeceras = (cookie?: string, origin = "http://localhost") => ({ host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.64.0.${n++}`, ...(cookie ? { cookie } : {}) });
  const pedir = (cuerpo: object, cookie?: string, origin?: string) => cambiar(new Request("http://localhost/api/admin/fases", { method: "POST", body: JSON.stringify(cuerpo), headers: cabeceras(cookie, origin) }));
  async function sesionDe(rol: "admin" | "coordinador" | "lector") {
    const correo = `fases.${rol}@tocaunavida.org`;
    await crearUsuario({ usuario: `fases.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
    const res = await login(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify({ usuario: correo, clave: CLAVE }), headers: cabeceras() }));
    return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
  }
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "fases", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48) });
    reiniciarEntorno();
  }, 120_000);
  afterEach(async () => { vi.useRealTimers(); await (await getDb()).collection(COL_FASES).deleteMany({}); });
  afterAll(async () => { await cerrarDb(); await mongo.stop(); });

  it("empieza con las fases iniciales y guarda versión, autor y lo que había", async () => {
    expect(await leerFases()).toEqual({ version: 0, fases: INI });
    const editar = (version: number, inicio: string) => cambiarFases({ version, cambio: { accion: "editar", fase: { ...de(INI, "f1"), inicio } } }, ANA, DIC);
    expect((await editar(0, "2027-02-17")).ok).toBe(true);
    expect(await fechasDe("f1")).toEqual({ inicio: "2027-02-17", fin: "2027-02-17" });
    // Quien partió de la versión anterior no pisa el cambio.
    expect(await editar(0, "2027-02-15")).toEqual({ ok: false, error: "conflicto" });
    const [a, b] = await Promise.all([editar(1, "2027-02-14"), editar(1, "2027-02-13")]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const d = await (await getDb()).collection<{ _id: string; historial: { por: string; cambio: string; antes: Fase[] }[] }>(COL_FASES).findOne({ _id: "jc-2027" });
    expect(d!.historial).toHaveLength(2);
    expect(d!.historial[0]).toMatchObject({ por: "Ana", cambio: "Editó «Fase 1: filtro y puntaje»: fechas: 16 feb – 17 feb 2027 → 17 feb 2027", antes: INI });
    expect((await vistaFases(DIC)).version).toBe(2);
  });

  it("solo Administración cambia las fases; los demás quedan en la auditoría", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: DIC });
    const [admin, coordinador, consulta] = [await sesionDe("admin"), await sesionDe("coordinador"), await sesionDe("lector")];
    const cuerpo = { version: 0, cambio: { accion: "mover", id: "f4", puesto: 2 } };
    expect((await pedir(cuerpo)).status).toBe(401);
    expect((await pedir(cuerpo, admin, "https://otro.org")).status).toBe(403);
    for (const c of [coordinador, consulta]) expect((await pedir(cuerpo, c)).status).toBe(403);
    expect((await leerFases()).version).toBe(0);
    const res = await pedir(cuerpo, admin);
    expect([res.status, await res.json()]).toEqual([200, { ok: true, aviso: "«Selección final» quedó en el puesto 3." }]);
    expect((await pedir(cuerpo, admin)).status).toBe(409);
    expect((await pedir({ version: 1, cambio: { accion: "ampliar", id: "f1", fin: "2027-02-30", correr: true } }, admin)).status).toBe(400);
    const acciones = (await (await getDb()).collection(COL_AUDITORIA).find({ accion: /^fases_/ }).toArray()).map((a) => a.accion);
    expect(acciones).toEqual(["fases_denegado", "fases_denegado", "fases_cambiadas"]);
  });
});
