// «Posibles duplicados» en el panel: quién decide, qué ve cada rol, decisiones que se pisan y la marca «Repetida».
// MongoDB en memoria. Todos los datos son falsos.
import { ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { POST } from "@/app/api/admin/duplicados/[id]/route";
import { POST as login } from "@/app/api/auth/login/route";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import CompararDuplicados from "@/modules/inscripcion/components/panel/CompararDuplicados";
import ListaDuplicados from "@/modules/inscripcion/components/panel/ListaDuplicados";
import { listarInscritos } from "@/modules/inscripcion/panel/consultas";
import { COL_DUPLICADOS, leerDecisiones, repetidasEntre } from "@/modules/inscripcion/panel/decisiones";
import { leerFiltros } from "@/modules/inscripcion/panel/filtros";
import { leerFiltrosDuplicados } from "@/modules/inscripcion/panel/filtrosDuplicados";
import { decidirGrupo, listarDuplicados, verGrupo, type CuerpoDecision } from "@/modules/inscripcion/panel/revision";
import { COLECCION } from "@/modules/inscripcion/repository";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const env = process.env as Record<string, string | undefined>;
const CLAVE = "Temporal-de-prueba-1";
const TODO = { paises: PAISES, verSensibles: true };
const URUGUAY = { paises: ["uy"] as PaisSlug[], verSensibles: false };
const ANA = { id: "a".repeat(24), nombre: "Ana Prueba" };
const SIN = leerFiltrosDuplicados({});
let mongo: MongoMemoryServer;
let n = 0;

/** Una inscripción sin nada en común con las demás, salvo lo que se le indique. */
async function inscrita(pais: PaisSlug, extra: Record<string, unknown> = {}): Promise<string> {
  n++;
  const _id = new ObjectId();
  const letras = [...String(n)].map((d) => "abcdefghij"[Number(d)]).join("");
  await (await getDb()).collection(COLECCION).insertOne({
    _id, convocatoria: "jc-2027", pais, radicado: `RAD-${n}`, nombres: `Nombre${letras}`, apellidos: `Apellido${letras}`, fechaNacimiento: "2006-05-05",
    correo: `p${n}@ejemplo.org`, whatsapp: `+5730000${1000 + n}`, tipoDocumento: pais === "uy" ? "ci" : "cc", documento: String(7_000_000 + n), sede: "x", ciudad: "x", edad: 20, alertas: [], creadoEn: new Date(1_800_000_000_000 + n * 60_000), ...extra,
  });
  return _id.toHexString();
}
const ver = async (id: string, alcance: Parameters<typeof verGrupo>[0] = TODO) => (await verGrupo(alcance, id, SIN))!;
type SinHuella<T> = T extends unknown ? Omit<T, "huella"> : never;
async function decidir(id: string, cuerpo: SinHuella<CuerpoDecision>, huella?: string) {
  return decidirGrupo(TODO, id, { ...cuerpo, huella: huella ?? (await ver(id)).huella } as CuerpoDecision, ANA);
}
const marcas = async (id: string) => (await ver(id)).registros.map((r) => r.marca);
function peticion(ruta: string, cuerpo: unknown, cookie?: string, origin = "http://localhost") {
  return new Request(`http://localhost${ruta}`, { method: "POST", body: JSON.stringify(cuerpo), headers: { host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.61.0.${n++ % 250}`, ...(cookie ? { cookie } : {}) } });
}
async function sesionDe(rol: "admin" | "coordinador" | "lector") {
  const correo = `persona.${n++}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `persona.dup${n}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  const res = await login(peticion("/api/auth/login", { usuario: correo, clave: CLAVE }));
  return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
}
const enviar = async (id: string, cuerpo: unknown, cookie?: string, origin?: string) => (await POST(peticion(`/api/admin/duplicados/${id}`, cuerpo, cookie, origin), { params: Promise.resolve({ id }) })).status;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { NODE_ENV: "test", MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_revision", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "secreto-de-prueba-de-al-menos-treinta-y-dos-caracteres" });
  reiniciarEntorno();
});
afterEach(async () => {
  for (const c of [COLECCION, COL_DUPLICADOS, COL_AUDITORIA]) await (await getDb()).collection(c).deleteMany({});
});
afterAll(async () => {
  await cerrarDb();
  await mongo?.stop();
});

describe("decidir", () => {
  it("solo Administración decide; el intento sin permiso queda registrado y no cambia nada", async () => {
    const a = await inscrita("uy", { correo: "x@ejemplo.org" });
    await inscrita("uy", { correo: "x@ejemplo.org" });
    const cuerpo = { tipo: "distintas", huella: (await ver(a)).huella };
    expect(await enviar(a, cuerpo)).toBe(401);
    for (const rol of ["coordinador", "lector"] as const) expect(await enviar(a, cuerpo, await sesionDe(rol))).toBe(403);
    expect(await leerDecisiones()).toEqual([]);
    const auditoria = (await getDb()).collection(COL_AUDITORIA);
    expect(await auditoria.countDocuments({ accion: "duplicado_denegado" })).toBe(2);
    const admin = await sesionDe("admin");
    expect(await enviar(a, cuerpo, admin, "https://otro.example")).toBe(403);
    expect(await enviar(a, { ...cuerpo, extra: 1 }, admin)).toBe(400);
    expect(await enviar(a, cuerpo, admin)).toBe(200);
    expect(await enviar(a, cuerpo, admin)).toBe(409);
    expect(await leerDecisiones()).toMatchObject([{ tipo: "distintas", por: "Persona admin", creadoEn: expect.any(Date) }]);
    // La auditoría lleva números de inscripción, no nombres ni correos.
    const { detalle } = (await auditoria.findOne({ accion: "duplicado_decidido" }))!;
    expect(detalle).toMatch(/^personas distintas: RAD-\d+, RAD-\d+$/);
  });

  it("misma persona: una se conserva, la otra queda repetida sin tocar la inscripción, y se puede deshacer", async () => {
    const a = await inscrita("col", { documento: "1234567" });
    const b = await inscrita("col", { documento: "1234567", tipoDocumento: "ti" });
    const col = (await getDb()).collection(COLECCION);
    const antes = await col.find().toArray();
    expect(await decidir(a, { tipo: "misma", ids: [a, b], conserva: b, nota: "Lo confirmó por teléfono" })).toMatchObject({ ok: true });
    expect(await ver(a)).toMatchObject({ decision: { tipo: "misma", por: "Ana Prueba", nota: "Lo confirmó por teléfono" }, registros: [{ marca: "repetida" }, { marca: "conserva" }] });
    expect(await repetidasEntre([a, b])).toEqual(new Set([a]));
    expect((await listarInscritos(TODO, leerFiltros({ orden: "antiguos" }))).filas.map((f) => f.repetida)).toEqual([true, false]);
    expect(await col.find().toArray()).toEqual(antes);

    expect(await decidir(a, { tipo: "reabierta" })).toMatchObject({ ok: true });
    expect((await ver(a)).decision).toBeUndefined();
    expect(await repetidasEntre([a, b])).toEqual(new Set());
    // Queda la historia completa.
    expect((await leerDecisiones()).map((d) => [d.version, d.tipo])).toEqual([[1, "misma"], [2, "reabierta"]]);
  });

  it("en un grupo de varias personas las no marcadas quedan como distintas, y se puede marcar otra persona", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push(await inscrita("col", { correo: "colegio@ejemplo.org" }));
    const [a, b, c, d, e] = ids as [string, string, string, string, string];
    await decidir(a, { tipo: "misma", ids: [a, b], conserva: a });
    expect(await marcas(a)).toEqual(["conserva", "repetida", undefined, undefined, undefined, undefined]);
    // Lo ya decidido no se cambia por este camino: primero hay que volver a revisar.
    expect(await decidir(a, { tipo: "misma", ids: [b, c], conserva: c })).toEqual({ ok: false, error: "conflicto" });
    expect(await decidir(a, { tipo: "misma", ids: [c, d, e], conserva: d })).toMatchObject({ ok: true });
    expect(await marcas(a)).toEqual(["conserva", "repetida", "repetida", "conserva", "repetida", undefined]);
    expect(await repetidasEntre(ids)).toEqual(new Set([b, c, e]));
  });

  it("rechaza lo que no cuadra con el grupo", async () => {
    const a = await inscrita("col", { correo: "x@ejemplo.org" });
    const b = await inscrita("col", { correo: "x@ejemplo.org" });
    const suelta = await inscrita("col");
    for (const [ids, conserva] of [[[a, a], a], [[a, b], suelta], [[a, suelta], a]] as const) {
      expect(await decidir(a, { tipo: "misma", ids: [...ids], conserva })).toEqual({ ok: false, error: "datos_invalidos" });
    }
    expect(await decidir(suelta, { tipo: "distintas" }, "0".repeat(32))).toEqual({ ok: false, error: "no_encontrado" });
    expect(await leerDecisiones()).toEqual([]);
  });

  it("dos personas a la vez: entra una sola; y no se guarda sobre un grupo que cambió", async () => {
    const a = await inscrita("col", { correo: "x@ejemplo.org" });
    const b = await inscrita("col", { correo: "x@ejemplo.org" });
    const { huella } = await ver(a);
    const r = await Promise.all([decidir(a, { tipo: "distintas" }, huella), decidir(a, { tipo: "misma", ids: [a, b], conserva: a }, huella), decidir(b, { tipo: "distintas" }, huella)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    await decidir(a, { tipo: "reabierta" });

    const vieja = (await ver(a)).huella;
    await inscrita("col", { correo: "x@ejemplo.org" });
    expect(await decidir(a, { tipo: "distintas" }, vieja)).toEqual({ ok: false, error: "conflicto" });
  });

  it("si entra otra inscripción vuelve a «Por revisar», conserva la marca y dice qué se había decidido", async () => {
    const a = await inscrita("col", { correo: "x@ejemplo.org" });
    const b = await inscrita("col", { correo: "x@ejemplo.org" });
    await decidir(a, { tipo: "misma", ids: [a, b], conserva: b });
    const c = await inscrita("col", { correo: "x@ejemplo.org" });
    const g = await ver(c);
    expect(g.decision).toBeUndefined();
    expect(g).toMatchObject({ anterior: { tipo: "misma" }, personas: [{ ids: [a, b], conserva: b }] });
    expect(await repetidasEntre([a, b, c])).toEqual(new Set([a]));
    expect(await listarDuplicados(TODO, SIN)).toMatchObject({ porRevisar: 1, total: 1 });
    await decidir(a, { tipo: "distintas" });
    expect(await repetidasEntre([a, b, c])).toEqual(new Set());
  });

  it("si se borra la que se conservaba, la otra deja de estar repetida: nadie queda sin inscripción", async () => {
    const a = await inscrita("col", { correo: "x@ejemplo.org" });
    const b = await inscrita("col", { correo: "x@ejemplo.org" });
    const c = await inscrita("col", { correo: "x@ejemplo.org" });
    await decidir(a, { tipo: "misma", ids: [a, b, c], conserva: c });
    await (await getDb()).collection(COLECCION).deleteOne({ _id: new ObjectId(c) });
    expect(await repetidasEntre([a, b])).toEqual(new Set());
    expect(await marcas(a)).toEqual([undefined, undefined]);
    expect((await ver(a)).decision).toBeUndefined();
  });
});

describe("qué ve cada persona", () => {
  it("de una inscripción de otro país no sale ningún dato del servidor, ni en la nota", async () => {
    const secreta = { nombres: "Reservadita", apellidos: "Oculta", documento: "9988776", tipoDocumento: "pasaporte", correo: "comun@ejemplo.org", whatsapp: "+573119998877", radicado: "RAD-SECRETO" };
    const ajena = await inscrita("col", secreta);
    const propia = await inscrita("uy", { correo: "comun@ejemplo.org" });
    await inscrita("col", { documento: "555" });
    await inscrita("col", { documento: "555", tipoDocumento: "ti" });
    await decidir(propia, { tipo: "misma", ids: [ajena, propia], conserva: ajena, nota: "Es Reservadita Oculta" });

    const g = await ver(propia, URUGUAY);
    expect(g.registros).toEqual([
      { reservada: true, pais: "col", creadoEn: expect.any(String), coincide: ["correo"], marca: "conserva" },
      expect.objectContaining({ reservada: false, id: propia, marca: "repetida" }),
    ]);
    const lista = await listarDuplicados(URUGUAY, SIN);
    expect(lista).toMatchObject({ total: 1, porRevisar: 0, filas: [{ id: propia, cantidad: 2, paises: ["uy"] }] });
    const html = renderToStaticMarkup(CompararDuplicados({ grupo: g, query: "", puedeDecidir: false })) + renderToStaticMarkup(await ListaDuplicados({ alcance: URUGUAY, filtros: SIN, puedeDecidir: false }));
    for (const texto of [JSON.stringify([g, lista]), html]) for (const dato of [ajena, "Reservadita", "Oculta", "9988776", "3119998877", "RAD-SECRETO", "asaporte"]) expect(texto).not.toContain(dato);
    expect(html).toContain("Inscripción de otro país");
    expect(html).not.toContain("Es la misma persona</button>");

    // Ni pidiéndola por su id, ni buscándola, ni con el filtro de otro país. Y sin alcance no ve nada.
    expect(await verGrupo(URUGUAY, ajena, SIN)).toBeNull();
    for (const f of [{ q: "Reservadita" }, { q: "9988776" }, { pais: "col" }]) expect((await listarDuplicados(URUGUAY, leerFiltrosDuplicados(f))).total).toBe(0);
    expect((await listarDuplicados({ paises: [], verSensibles: false }, SIN)).hay).toBe(false);
    // Quien no ve todo el grupo tampoco puede decidir sobre él.
    expect(await decidirGrupo(URUGUAY, propia, { tipo: "reabierta", huella: (await ver(propia)).huella }, ANA)).toEqual({ ok: false, error: "no_encontrado" });
  });

  it("filtra, pone primero lo pendiente y lo más fuerte, y ofrece el siguiente por revisar", async () => {
    const correo = await inscrita("uy", { correo: "x@ejemplo.org", nombres: "José", apellidos: "Muñoz" });
    await inscrita("uy", { correo: "x@ejemplo.org" });
    const doc = await inscrita("col", { documento: "12-345" });
    await inscrita("ecu", { documento: "12345" });
    const tel = await inscrita("col", { whatsapp: "+5799" });
    await inscrita("col", { whatsapp: "+5799" });
    const ids = async (f: Record<string, string>) => (await listarDuplicados(TODO, leerFiltrosDuplicados(f))).filas.map((x) => x.id);
    expect(await ids({})).toEqual([doc, correo, tel]);
    await decidir(doc, { tipo: "distintas" });
    expect(await ids({})).toEqual([correo, tel, doc]);
    expect(await ids({ revision: "revisado" })).toEqual([doc]);
    expect(await ids({ motivo: "whatsapp" })).toEqual([tel]);
    expect(await ids({ pais: "ecu" })).toEqual([doc]);
    expect(await ids({ q: "munoz jose" })).toEqual([correo]);
    expect(await ids({ q: "12345", revision: "raro", pais: "xx", pagina: "-4" })).toEqual([doc]);
    expect((await ver(doc)).siguiente).toBe(correo);
    expect((await verGrupo(TODO, doc, leerFiltrosDuplicados({ motivo: "whatsapp" })))!.siguiente).toBe(tel);
  });
});
