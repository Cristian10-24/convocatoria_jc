// Contratos y lista de espera: cómo se lee ZapSign, en qué va cada contrato y cómo pasan los cupos. ZapSign es simulado y las personas, inventadas.
import { MongoMemoryServer } from "mongodb-memory-server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as api } from "@/app/api/admin/seleccion/contratos/route";
import { permisosContratos } from "@/app/_datos/contratos";
import type { Rol } from "@/modules/auth/config/roles";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario, iniciarSesion } from "@/modules/auth/service";
import { nombreCookie } from "@/modules/auth/sesion";
import { Accion as EsquemaAccion, type Accion } from "@/modules/contratos/acciones";
import { estadoContrato, SIN_MOVIMIENTOS, siguiente, situacion, type Fila, type Movimientos } from "@/modules/contratos/calculo";
import Contratos from "@/modules/contratos/components/Contratos";
import { esDeZapsign, mensajeWhatsapp, numeroWhatsapp, plantillaDe, type Estado, type Plantilla } from "@/modules/contratos/config";
import { leerFiltros } from "@/modules/contratos/filtros";
import { interpretar, type DocumentoCrudo } from "@/modules/contratos/lectura";
import { COL_CIUDADES, COL_CONFIG, COL_DOCUMENTOS, leerConfig } from "@/modules/contratos/repository";
import { actualizar, antesDeEscribir, cambiar, contexto, cuposDeHoy, destinatarios, estadoCiudad, hayTramite, novedad, plantillasQueFaltan, rarosDe, tramiteDe, verSiguiente, type CiudadFinal, type Comentario, type Fuente, type GrupoCorreo, type Persona } from "@/modules/contratos/service";
import { mismoNombre, numeroDocumento } from "@/modules/contratos/texto";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { zapsignSimulado } from "./zapsign-simulado";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const id = (n: number) => n.toString(16).padStart(24, "0"), num = (x: string) => parseInt(x, 16), BOG = "col|bogota", QUITO = "ecu|quito";
/** m mujer, n no binaria, c colegio. Sin «c», bachiller. */
const f = (n: number, total: number, x = ""): Fila => ({ id: id(n), total, muj: x.includes("m"), nb: x.includes("n"), col: x.includes("c"), bac: !x.includes("c") });
const cupos = (x: Partial<Record<"muj" | "nb" | "col" | "bac", number>> = {}) => ({ muj: 0, nb: 0, col: 0, bac: 0, ...x });
const HORA = 3_600_000, DIA = 24 * HORA;

describe("Leer un documento de ZapSign", () => {
  const firmante = (name: string, x = {}) => ({ name, email: "", status: "new", signed_at: null, sign_url: "https://app.zapsign.com.br/verificar/x", ...x }), si = { status: "signed", signed_at: "2027-03-02T15:00:00Z" };
  const doc = (respuestas: [string, string][], signers: ReturnType<typeof firmante>[], x = {}): DocumentoCrudo => ({ token: "t", status: "pending", created_at: "2027-03-01T15:00:00Z", answers: respuestas.map(([variable, value]) => ({ variable, value })), signers, ...x });
  it("un mayor de edad: sus datos y su firma, sin acudiente", () => {
    const { lectura } = interpretar(doc([["{{Tipo de documento}}", "CC"], ["{{Número de documento}}", "1.020.300"], ["{{Ciudad de expedición}}", "Cali"], ["{{Nombre completo}}", "Ana Ruiz"], ["{{Ciudad}}", "Bogotá"]], [firmante("Ana Ruiz", si)], { status: "signed" }));
    expect(lectura).toMatchObject({ participante: { nombre: "Ana Ruiz", documento: "1.020.300", ciudad: "Bogotá", firmadoEn: new Date("2027-03-02T15:00:00Z") }, acudiente: null, cerrado: true, lleno: true });
    expect(estadoContrato(lectura, false)).toBe("fir");
    // Un menor que firmó la plantilla de mayores no tiene un contrato válido.
    expect(estadoContrato(lectura, true)).toBe("una");
  });
  it("un menor de edad: el acudiente se reconoce por el nombre del campo, o porque se pide por segunda vez", () => {
    const con = (l: [string, string][], signers = [firmante("Leo Paz", si), firmante("Rosa Paz", { email: "rosa@ejemplo.org" })]) => interpretar(doc(l, signers)).lectura;
    const datos = { participante: { nombre: "Leo Paz", documento: "11", ciudad: "Quito", firmadoEn: expect.any(Date) }, acudiente: { nombre: "Rosa Paz", documento: "22", ciudad: "Loja", correo: "rosa@ejemplo.org" }, cerrado: false };
    const dicho = con([["DOCUMENTO", "11"], ["NOMBRE COMPLETO", "Leo Paz"], ["CIUDAD", "Quito"], ["DOCUMENTO ACUDIENTE", "22"], ["NOMBRE DEL ACUDIENTE", "Rosa Paz"], ["CIUDAD ACUDIENTE", "Loja"], ["CORREO ACUDIENTE", "rosa@ejemplo.org"]]);
    expect(dicho).toMatchObject(datos);
    expect(dicho.acudiente!.firmadoEn).toBeUndefined();
    expect(con([["Documento de identidad", "11"], ["Nombre completo", "Leo Paz"], ["Ciudad", "Quito"], ["Documento de identidad 2", "22"], ["Nombre completo 2", "Rosa Paz"], ["Ciudad 2", "Loja"], ["Correo", "rosa@ejemplo.org"]])).toMatchObject(datos);
    // El orden de los firmantes no importa: se reconoce por el correo.
    const alReves = con([["DOCUMENTO", "11"], ["NOMBRE COMPLETO", "Leo Paz"], ["CIUDAD", "Quito"], ["DOCUMENTO ACUDIENTE", "22"], ["NOMBRE DEL ACUDIENTE", "Rosa Paz"], ["CIUDAD ACUDIENTE", "Loja"], ["CORREO ACUDIENTE", "Rosa@Ejemplo.org"]], [firmante("R. Paz", { email: "rosa@ejemplo.org" }), firmante("Leo Paz", si)]);
    expect([Boolean(alReves.participante.firmadoEn), Boolean(alReves.acudiente!.firmadoEn), estadoContrato(alReves, true)]).toEqual([true, false, "una"]);
  });
  it("con una sola firma nunca queda firmado, aunque ZapSign lo dé por firmado; un rechazo manda", () => {
    const antes = interpretar(doc([["DOCUMENTO", "11"], ["CORREO ACUDIENTE", "rosa@ejemplo.org"]], [firmante("Leo Paz", si)], { status: "signed" })).lectura;
    expect([antes.cerrado, estadoContrato(antes, true)]).toEqual([false, "una"]);
    const no = interpretar(doc([["DOCUMENTO", "11"]], [firmante("Leo Paz", si)], { status: "refused", rejected_reason: "Vive lejos" })).lectura;
    expect([no.cerrado, no.motivo, estadoContrato(no, true)]).toEqual([true, "Vive lejos", "rec"]);
    expect(interpretar(doc([], [firmante("Proveedor")])).lectura.lleno).toBe(false);
  });
});

describe("En qué va una ciudad", () => {
  const paso = (de: number, a: number, en = new Date(0)) => ({ de: id(de), a: id(a), por: "Ana", usuarioId: "a", en });
  const ver = (c: Parameters<typeof situacion>[0], m: Partial<Movimientos> = {}, k: Record<number, Estado> = {}, limite: number | null = null, ahora = 0) => situacion(c, { ...SIN_MOVIMIENTOS, ...m }, (x) => k[num(x)] ?? "por", limite, ahora);
  const sigue = (c: Parameters<typeof situacion>[0], n: number, m: Partial<Movimientos> = {}) => { const g = siguiente(c, ver(c, m), id(n)); return g && { ...g, f: num(g.f.id) }; };
  it("recibe el cupo quien tiene más puntaje, salvo que sin otra persona ya no se cumpla un mínimo", () => {
    const c = { cupos: cupos({ col: 1, muj: 1 }), sel: [f(1, 90, "m"), f(2, 85, "c"), f(3, 80)], esp: [f(4, 79), f(5, 78, "m"), f(6, 70, "c")] };
    expect(sigue(c, 3)).toEqual({ f: 4, salta: 0, imposible: false });
    expect(sigue(c, 2)).toEqual({ f: 6, salta: 2, meta: "col", imposible: false });
    expect(sigue(c, 1)).toMatchObject({ f: 5, meta: "muj" });
    expect(sigue(c, 3, { no: { [id(4)]: { por: "Ana", usuarioId: "a", en: new Date(0) } } })).toMatchObject({ f: 5, salta: 0 });
    expect(sigue({ ...c, esp: [f(4, 79)] }, 2)).toMatchObject({ f: 4, imposible: true });
    expect(sigue({ ...c, esp: [] }, 2)).toBeNull();
    // Un mínimo que ya no se cumplía al confirmar no se vuelve a pedir.
    expect(sigue({ ...c, cupos: cupos({ nb: 1 }) }, 1)).toMatchObject({ f: 4, imposible: false });
  });
  it("un cupo que pasa cambia de persona, y se vence solo quien no ha firmado", () => {
    const c = { cupos: cupos(), sel: [f(1, 90), f(2, 80)], esp: [f(3, 70), f(4, 60)] }, m = { pasos: [paso(2, 3, new Date(200))] };
    const s = ver(c, m, { 1: "fir", 2: "rec" }, 100, 300);
    expect(s.titulares.map((t) => [num(t.f.id), t.estado])).toEqual([[1, "fir"], [2, "pas"], [3, "por"]]);
    expect([s.q, s.porPasar, s.espera.map((x) => num(x.id)), s.completa]).toEqual([2, 0, [4], false]);
    expect(ver(c, {}, { 1: "fir", 2: "una" }, 100, 99).titulares[1]!.estado).toBe("una");
    expect(ver(c, {}, { 1: "fir", 2: "una" }, 100, 100)).toMatchObject({ porPasar: 1, cuenta: { ven: 1, fir: 1 } });
    expect(ver(c, {}, { 1: "fir", 2: "fir" }, 100, 300).completa).toBe(true);
    // Sin haber leído ZapSign después del final, nadie se da por vencido.
    const sin = situacion(c, SIN_MOVIMIENTOS, (x) => (num(x) === 1 ? "fir" : "env"), 100, 300, false);
    expect([sin.porPasar, sin.titulares.map((t) => [t.estado, t.duda])]).toEqual([0, [["fir", undefined], ["env", true]]]);
  });
});

describe("Plantillas y mensajes", () => {
  it("la de una ciudad manda sobre la de su país, y solo se aceptan enlaces de ZapSign", () => {
    const l: Plantilla[] = [{ pais: "col", edad: "men", lugar: "", url: "https://app.zapsign.com.br/a" }, { pais: "col", edad: "men", lugar: BOG, url: "https://app.zapsign.com.br/b" }];
    const de = (lugar: string, edad: "men" | "may") => plantillaDe(l, { id: lugar, pais: lugar.slice(0, 3) as PaisSlug }, edad)?.url.at(-1);
    expect([de(BOG, "men"), de("col|cali", "men"), de(BOG, "may"), de(QUITO, "men")]).toEqual(["b", "a", undefined, undefined]);
    expect(["https://app.zapsign.com.br/verificar/doc/x", "https://app.zapsign.co/verificar/doc/x", "http://app.zapsign.com.br/x", "https://zapsign.com.br.otro.com/x", "https://otrozapsign.com.br/x", "https://app.zapsign.com.br"].map(esDeZapsign)).toEqual([true, true, false, false, false, false]);
  });
  it("el número lleva el indicativo del país, sin repetirlo", () => {
    expect([numeroWhatsapp("col", "300 123 4567"), numeroWhatsapp("col", "+57 300 123 4567"), numeroWhatsapp("col", "573001234567"), numeroWhatsapp("ecu", "0991234567"), numeroWhatsapp("ecu", "+573001234567"), numeroWhatsapp("uy", "")]).toEqual(["573001234567", "573001234567", "573001234567", "593991234567", "573001234567", ""]);
  });
  it("el mensaje cambia según lo que falta", () => {
    const m = (estado: Estado, x = {}) => mensajeWhatsapp({ nombre: "Leo", yo: "Ana", estado, hasta: "15 mar 2027", ...x });
    expect(m("una", { acudiente: "Rosa Paz" })).toContain("Falta la de tu acudiente, Rosa Paz.");
    expect(m("env")).toContain("falta tu firma en el contrato");
    expect(m("por", { enlace: "https://app.zapsign.com.br/a" })).toContain("https://app.zapsign.com.br/a");
    expect(m("por")).toContain("con el enlace que te llegó por correo");
    expect(m("por")).not.toContain("Si ya lo firmaste");
    expect(m("por", { sinDatos: true })).toContain("Si ya lo firmaste, no tienes que hacer nada más.");
    expect(m("por", { sinDatos: true, termino: "15 mar 2027" })).toMatch(/terminó el 15 mar 2027\. ¿Alcanzaste a firmarlo\?/);
  });
  it("un documento y un nombre se comparan sin puntos, tildes ni orden", () => {
    expect(numeroDocumento("1.020.300-4")).toBe(numeroDocumento("010203004"));
    expect([mismoNombre("Leonardo Paz Díaz", "PAZ DIAZ LEONARDO"), mismoNombre("Leonardo Paz Díaz", "Leonardo Díaz"), mismoNombre("Leonardo Paz", "Leonardo"), mismoNombre("Ana Ruiz", "Ana Paz")]).toEqual([true, true, false, false]);
  });
});

// ---------- Con base de datos ----------
const env = process.env as Record<string, string | undefined>, Z = zapsignSimulado();
let mongo: MongoMemoryServer;
const mundo = { ciudades: [] as CiudadFinal[], notas: [] as (Comentario & { de: string })[], hasta: "2999-03-15" as string | null };
/** Impar: mayor de edad. Par: menor. La 10 y la 12 son de Quito. */
const persona = (n: number): Persona => ({
  id: id(n), radicado: `R-${n}`, nombre: `Nombre${n} Apellido${n}`, nombres: `Nombre${n}`, pais: n >= 10 ? "ecu" : "col", correo: `p${n}@ejemplo.org`, telefono: n >= 10 ? "+593990000000" : "+573000000000", fechaNacimiento: n % 2 ? "2000-01-01" : `${new Date().getFullYear() - 15}-01-01`, documento: String(1000 + n),
  acudiente: n % 2 ? null : { nombre: `Contacto${n} Apellido`, correo: `c${n}@ejemplo.org`, telefono: "+573000000001", relacion: "Tía" },
});
const fuente: Fuente = {
  confirmadas: async () => mundo.ciudades, lugares: async () => [{ id: BOG, pais: "col", nombre: "Bogotá D.C." }, { id: QUITO, pais: "ecu", nombre: "Quito" }], hasta: async () => mundo.hasta,
  personas: async (l) => new Map(l.map((x) => [x, persona(num(x))])),
  seguimiento: async (l) => { const m = new Map<string, Comentario[]>(); for (const x of mundo.notas) if (l.includes(x.de)) m.set(x.de, [x, ...(m.get(x.de) ?? [])]); return m; },
  comentar: async (de, texto, por, en) => { mundo.notas.push({ de, id: String(mundo.notas.length), texto, por: por.nombre, en: en.getTime() }); },
};
const TODO = { paises: PAISES, verSensibles: true }, SOLO_COL = { paises: ["col"] as PaisSlug[], verSensibles: false }, ANA = { id: "a", nombre: "Ana Gómez" }, ADMIN = permisosContratos("admin"), MONITOR = permisosContratos("lector");
const ver = async (ahora?: number) => (await contexto(fuente, TODO, ahora)).ciudades[0]!, estados = async (ahora?: number) => Object.fromEntries((await ver(ahora)).s.titulares.map((t) => [num(t.f.id), t.estado]));
const leer = () => actualizar(fuente, Date.now());
type Cambio = Exclude<Accion, { accion: "actualizar" | "siguiente" }>;
const hacer = async (a: object, permisos = ADMIN, alcance: typeof SOLO_COL = TODO as never, ahora?: number) => cambiar(fuente, alcance, permisos, ANA, { lugar: BOG, revision: (await ver()).mov.revision, ...a } as Cambio, ahora);
const pasar = async (de: number, a: number, permisos = ADMIN) => hacer({ accion: "pasar", id: id(de), a: id(a) }, permisos);
const adulto = (n: number) => Z.llenar({ documento: persona(n).documento, nombre: persona(n).nombre }), menor = (n: number) => Z.llenar({ documento: persona(n).documento, nombre: persona(n).nombre, acudiente: { documento: String(5000 + n), nombre: `Madre${n} Apellido`, correo: `m${n}@ejemplo.org` } });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "contratos", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48) });
}, 120_000);
afterAll(async () => { vi.unstubAllGlobals(); delete env.ZAPSIGN_TOKEN; await cerrarDb(); await mongo?.stop(); });
beforeEach(async () => {
  env.ZAPSIGN_TOKEN = "clave-de-mentira";
  reiniciarEntorno();
  Z.docs.clear(); Object.assign(Z.estado, { caido: false, lento: 0, pedidos: [], raro: new Set() }); Z.instalar();
  const db = await getDb();
  await Promise.all([COL_CIUDADES, COL_CONFIG, COL_DOCUMENTOS, COL_AUDITORIA].map((c) => db.collection(c).deleteMany({})));
  Object.assign(mundo, { notas: [], hasta: "2999-03-15", ciudades: [
    { lugar: BOG, confirmacion: "c1", en: new Date(Date.now() - DIA), cupos: cupos({ col: 1 }), sel: [f(1, 90), f(2, 85, "c"), f(3, 80)], esp: [f(4, 79), f(5, 78), f(6, 77, "cm")], reservado: true },
    { lugar: QUITO, confirmacion: "q1", en: new Date(), cupos: cupos(), sel: [f(11, 90)], esp: [f(13, 60)], reservado: false }] });
});

describe("Los estados llegan de ZapSign", () => {
  it("cada contrato se reconoce por el documento, página por página, y solo se vuelve a leer lo que puede cambiar", async () => {
    for (let i = 0; i < 30; i++) Z.docs.set(`otro-${i}`, { token: `otro-${i}`, status: "pending", name: "Proveedor", created_at: new Date().toISOString(), last_update_at: "", deleted: i === 0, answers: [], signers: [] });
    const [a, b] = [adulto(1), menor(2)];
    Z.firmar(a); Z.firmar(b);
    expect(await leer()).toMatchObject({ ok: true, quedan: 0 });
    expect(Z.estado.pedidos.filter((x) => x.includes("page="))).toHaveLength(2);
    expect(Z.estado.pedidos).not.toContain("/api/v1/docs/otro-0/");
    expect(Z.estado.pedidos[0]).toMatch(/created_from=\d{4}-\d\d-\d\d&created_to=\d{4}-\d\d-\d\d$/);
    expect(await estados()).toEqual({ 1: "fir", 2: "una", 3: "por" });
    expect((await contexto(fuente, TODO)).raros).toEqual([]);
    Z.firmar(b, "acudiente"); Z.estado.pedidos = [];
    await leer();
    expect(await estados()).toMatchObject({ 2: "fir" });
    expect(Z.estado.pedidos).not.toContain(`/api/v1/docs/${a}/`);
    // Un documento que ya no está deja de contar.
    Z.docs.get(b)!.deleted = true;
    await leer();
    expect(await estados()).toMatchObject({ 2: "por" });
    expect(JSON.stringify(await (await getDb()).collection(COL_DOCUMENTOS).find().toArray())).not.toContain("verificar");
  });
  it("si alguien llena la plantilla dos veces vale el firmado y, si no, el último", async () => {
    const [a] = [adulto(1)]; Z.docs.get(a)!.created_at = new Date(Date.now() - HORA).toISOString(); Z.firmar(a);
    adulto(1);
    await leer();
    expect(await estados()).toMatchObject({ 1: "fir" });
    const [viejo, nuevo] = [adulto(3), adulto(3)]; Z.docs.get(viejo)!.created_at = new Date(Date.now() - HORA).toISOString(); Z.rechazar(viejo, "Me equivoqué");
    Z.firmar(nuevo);
    await leer();
    expect(await estados()).toMatchObject({ 3: "fir" });
  });
  it("lo que no coincide no cambia ningún estado, y se une a mano", async () => {
    const t = Z.llenar({ documento: "999", nombre: "Apellido3 Nombre3", ciudad: "Bogotá D.C." }), otro = Z.llenar({ documento: "1001", nombre: "Pedro Pérez" }), raro = adulto(3);
    Z.estado.raro.add(raro);
    Z.llenar({ documento: "", nombre: "Alguien Más", ciudad: "Lima" });
    await leer();
    const c = await contexto(fuente, TODO), de = (x: string) => c.raros.find((r) => r.doc.token === x);
    expect(await estados()).toEqual({ 1: "por", 2: "por", 3: "por" });
    expect(de(t)).toMatchObject({ motivo: "Escribió el documento 999", sugerida: id(3) });
    expect(de(otro)?.motivo).toContain("que es de otra persona");
    expect(de(raro)?.motivo).toBe("No pudimos leer este documento");
    expect(rarosDe(await contexto(fuente, { paises: ["ecu"] }), { paises: ["ecu"] })).toEqual([]);
    expect(rarosDe(await contexto(fuente, SOLO_COL), SOLO_COL).map((r) => r.doc.token)).toEqual([t]);
    expect(await hacer({ accion: "unir", token: t, id: id(3) }, MONITOR)).toMatchObject({ ok: false, error: "sin_permiso" });
    expect(await hacer({ accion: "unir", token: t, id: id(11) }, ADMIN, SOLO_COL)).toMatchObject({ ok: false });
    expect(await hacer({ accion: "unir", token: t, id: id(3) })).toMatchObject({ ok: true, cambio: "unió un documento de ZapSign: R-3" });
    expect(await hacer({ accion: "unir", token: otro, id: id(3) })).toMatchObject({ ok: false, error: "conflicto" });
    expect(await estados()).toMatchObject({ 3: "env" });
    Z.firmar(t); await leer();
    expect(await estados()).toMatchObject({ 3: "fir" });
  });
  it("si ZapSign no responde se conserva lo último, y un límite por minuto se espera", async () => {
    Z.firmar(adulto(1)); Z.estado.lento = 1;
    expect(await leer()).toMatchObject({ ok: true });
    const { leidoEn } = await leerConfig();
    Z.estado.caido = true;
    expect(await actualizar(fuente, Date.now() + 5)).toMatchObject({ ok: false, error: "servicio" });
    expect(await leerConfig()).toMatchObject({ leidoEn, fallo: expect.any(Date) });
    expect(await estados()).toMatchObject({ 1: "fir" });
    Z.estado.caido = false;
    await leer();
    expect((await leerConfig()).fallo).toBeUndefined();
  });
  it("sin la clave no se llama a nada, y se puede seguir trabajando", async () => {
    delete env.ZAPSIGN_TOKEN; reiniciarEntorno();
    expect(await leer()).toMatchObject({ ok: false });
    expect(Z.estado.pedidos).toEqual([]);
  });
});

describe("Pasar el cupo", () => {
  it("lo recibe quien sigue; vuelve mientras no haya empezado su contrato", async () => {
    Z.rechazar(adulto(3), "No puede asistir"); await leer();
    expect(await verSiguiente(fuente, TODO, ADMIN, BOG, id(3))).toMatchObject({ siguiente: { id: id(4), puntos: 79, sinPlantilla: true, telefonos: [{ nombre: "Contacto4 Apellido" }, { nombre: persona(4).nombre }] } });
    expect(await verSiguiente(fuente, SOLO_COL, permisosContratos("coordinador"), BOG, id(2))).toMatchObject({ siguiente: { id: id(6), puntos: null, razon: expect.stringContaining("un estudiante de colegio") } });
    expect(await verSiguiente(fuente, TODO, MONITOR, BOG, id(3))).toMatchObject({ ok: false });
    expect(await pasar(3, 5)).toMatchObject({ ok: false, mensaje: expect.stringContaining("Cambió quién sigue") });
    expect(await pasar(3, 4, MONITOR)).toMatchObject({ ok: false, error: "sin_permiso" });
    expect(await pasar(3, 4)).toMatchObject({ ok: true, cambio: "Bogotá D.C.: pasó un cupo: R-3 a R-4" });
    expect(await estados()).toEqual({ 1: "por", 2: "por", 3: "pas", 4: "por" });
    expect(await tramiteDe(fuente, id(3), "col")).toMatchObject({ cupo: "paso", detalle: "Rechazó la firma" });
    expect(await tramiteDe(fuente, id(4), "col")).toMatchObject({ cupo: "con", deLista: true });
    expect(await hacer({ accion: "devolver", id: id(3) })).toMatchObject({ ok: true });
    expect((await ver()).s.espera.map((x) => num(x.id))).toEqual([4, 5, 6]);
    await pasar(3, 4); menor(4); await leer();
    expect(await hacer({ accion: "devolver", id: id(3) })).toMatchObject({ ok: false, mensaje: expect.stringContaining("ya empezó su contrato") });
  });
  it("no pasa si la persona acaba de firmar, ni con una lectura vieja, ni dos veces a la vez", async () => {
    const t = adulto(1); await leer();
    Z.firmar(t);
    expect(await pasar(1, 4)).toMatchObject({ ok: false, mensaje: expect.stringContaining("ya firmó") });
    expect(await hacer({ accion: "pasar", id: id(3), a: id(4) }, ADMIN, TODO as never, Date.now() + HORA)).toMatchObject({ ok: false, mensaje: expect.stringContaining("hace rato") });
    // Llenó y firmó después de la última lectura: el panel todavía no conoce ese contrato.
    const nuevo = adulto(3); Z.firmar(nuevo);
    expect(await pasar(3, 4)).toMatchObject({ ok: false, mensaje: expect.stringContaining("ya firmó") });
    Z.docs.get(nuevo)!.deleted = true; await leer();
    const r = await Promise.all([pasar(3, 4), pasar(3, 4)]);
    expect(r.map((x) => x.ok).sort()).toEqual([false, true]);
    menor(2); await leer(); Z.estado.caido = true;
    expect(await pasar(2, 6)).toMatchObject({ ok: false, error: "servicio" });
  });
  it("quien no lo acepta deja de seguir, y se puede devolver a la lista", async () => {
    await leer();
    expect(await hacer({ accion: "noAcepta", id: id(4) })).toMatchObject({ ok: true });
    expect(await hacer({ accion: "noAcepta", id: id(4) })).toMatchObject({ ok: false });
    expect(await verSiguiente(fuente, TODO, ADMIN, BOG, id(3))).toMatchObject({ siguiente: { id: id(5) } });
    expect(await tramiteDe(fuente, id(4), "col")).toMatchObject({ cupo: "sin" });
    expect(await hacer({ accion: "vuelve", id: id(4) })).toMatchObject({ ok: true });
    expect(await verSiguiente(fuente, TODO, ADMIN, BOG, id(3))).toMatchObject({ siguiente: { id: id(4) } });
  });
  it("cuando se acaba el plazo se vencen los que faltan, y nadie pierde el cupo solo", async () => {
    Z.firmar(adulto(1)); await leer();
    mundo.hasta = "2020-01-01";
    expect(await estados()).toEqual({ 1: "fir", 2: "ven", 3: "ven" });
    expect(estadoCiudad(await ver(), false)[0]).toBe("Cupos por pasar");
    await pasar(3, 4);
    expect(await estados()).toMatchObject({ 3: "pas", 4: "por" });
  });
  it("con un contrato empezado o un cupo movido la ciudad ya no se puede volver a seleccionar", async () => {
    expect(await hayTramite(fuente, [id(1)])).toBe(false);
    adulto(1); await leer();
    expect([await hayTramite(fuente, [id(3)]), await hayTramite(fuente, [id(11)])]).toEqual([true, false]);
  });
  it("a la lista de espera se le dice que no solo cuando todos firmaron", async () => {
    Z.firmar(adulto(11)); await leer();
    const r = await cuposDeHoy(fuente);
    expect([r.sin.map(num), r.esperan.map(num), r.con.map(num)]).toEqual([[13], [4, 5, 6], [1, 2, 3, 11]]);
  });
});

describe("Sin conexión a ZapSign", () => {
  const desconectar = () => { delete env.ZAPSIGN_TOKEN; reiniciarEntorno(); }, MIRO = { sinZapsign: { revisado: true, motivo: "Avisó por teléfono que no viaja" } };
  it("pasar o devolver un cupo pide haberlo revisado allá, y el motivo queda a la vista", async () => {
    desconectar();
    const pide = { ok: false, mensaje: expect.stringContaining("no sabe si Nombre3 Apellido3 ya firmó") };
    expect(await pasar(3, 4)).toMatchObject(pide);
    expect((await ver()).mov.pasos).toEqual([]);
    expect(await hacer({ accion: "pasar", id: id(3), a: id(4), ...MIRO })).toMatchObject({ ok: true, cambio: "Bogotá D.C.: pasó un cupo: R-3 a R-4 (sin conexión a ZapSign, revisado a mano)" });
    expect((await ver()).mov.pasos).toMatchObject([{ motivo: MIRO.sinZapsign.motivo, por: ANA.nombre }]);
    // Al devolverlo, quien pudo firmar es la otra persona.
    expect(await hacer({ accion: "devolver", id: id(3) })).toMatchObject({ ok: false, mensaje: expect.stringContaining("no sabe si Nombre4 Apellido4 ya firmó") });
    expect(await hacer({ accion: "devolver", id: id(3), ...MIRO })).toMatchObject({ ok: true });
    expect(mundo.notas).toMatchObject([{ de: id(3), texto: `Le devolvieron el cupo sin conexión a ZapSign. Motivo: ${MIRO.sinZapsign.motivo}` }]);
    expect(Z.estado.pedidos).toEqual([]);
  });
  it("la confirmación y un motivo escrito son obligatorios en el pedido", () => {
    const vale = (sinZapsign: object) => EsquemaAccion.safeParse({ accion: "pasar", lugar: BOG, revision: 0, id: id(3), a: id(4), sinZapsign }).success;
    expect([vale(MIRO.sinZapsign), vale({ ...MIRO.sinZapsign, revisado: false }), vale({ revisado: true, motivo: "          no" }), vale({ revisado: true })]).toEqual([true, false, false, false]);
  });
  it("con conexión no se pide, y la confirmación a mano no salta la revisión de ZapSign", async () => {
    Z.firmar(adulto(3)); await leer();
    expect(await hacer({ accion: "pasar", id: id(3), a: id(4), ...MIRO })).toMatchObject({ ok: false, mensaje: expect.stringContaining("ya firmó") });
    expect(await pasar(1, 4)).toMatchObject({ ok: true });
    expect((await ver()).mov.pasos[0]).not.toHaveProperty("motivo");
  });
  it("al terminar el plazo nadie queda vencido: no se sabe si firmaron", async () => {
    desconectar(); mundo.hasta = "2020-01-01";
    const x = await ver(), c = await contexto(fuente, TODO);
    expect(await estados()).toEqual({ 1: "por", 2: "por", 3: "por" });
    expect([x.s.porPasar, x.s.titulares.every((t) => t.duda), estadoCiudad(x, c.sinDatos)[0]]).toEqual([0, true, "Sin datos"]);
    expect(novedad(c, x.s.titulares[0]!)).toBe("El plazo terminó el 1 ene. Revisa en ZapSign si firmó");
    expect(await tramiteDe(fuente, id(1), "col")).toMatchObject({ estado: "por", nombre: "Sin datos" });
    const r = await cuposDeHoy(fuente);
    expect([r.sin, r.sinDatos]).toEqual([[], true]);
  });
  it("una lectura hecha antes de terminar el plazo tampoco alcanza", async () => {
    Z.firmar(adulto(1)); await leer();
    const manana = Date.now() + 2 * DIA; mundo.hasta = new Date(Date.now() + DIA / 2).toISOString().slice(0, 10);
    expect(await estados(manana + DIA)).toEqual({ 1: "fir", 2: "por", 3: "por" });
  });
  it("si ya se le escribió a alguien por WhatsApp, la ciudad no se puede volver a seleccionar", async () => {
    desconectar();
    expect(await hayTramite(fuente, [id(1), id(3)])).toBe(false);
    expect(await hacer({ accion: "whatsapp", id: id(3) })).toMatchObject({ ok: true });
    expect(mundo.notas.at(-1)!.texto).toBe("Abrió WhatsApp con un recordatorio: sin datos.");
    expect([await hayTramite(fuente, [id(1), id(3)]), await hayTramite(fuente, [id(11)])]).toEqual([true, false]);
  });
});

describe("Plantillas y seguimiento", () => {
  const plantilla = (revision: number, x = {}) => hacer({ accion: "plantilla", revision, valor: { pais: "col", edad: "may", lugar: "", url: "https://app.zapsign.com.br/verificar/doc/may", ...x } });
  it("una por país y edad, con la de una ciudad por encima; dos personas no se pisan", async () => {
    expect(plantillasQueFaltan(await contexto(fuente, TODO))).toHaveLength(4);
    expect(await plantilla(0)).toMatchObject({ ok: true, cambio: "guardó la plantilla: Colombia, mayores de edad" });
    expect(await plantilla(0)).toMatchObject({ ok: false, error: "conflicto" });
    expect(await plantilla(1, { edad: "men" })).toMatchObject({ ok: false, mensaje: expect.stringContaining("Ese enlace ya es el de Colombia, mayores de edad") });
    expect(await plantilla(1, { edad: "men", lugar: BOG, url: "https://app.zapsign.com.br/verificar/doc/bog" })).toMatchObject({ ok: true });
    expect(plantillasQueFaltan(await contexto(fuente, SOLO_COL))).toEqual([]);
    expect(await hacer({ accion: "quitarPlantilla", revision: 2, pais: "col", edad: "men", lugar: BOG }, permisosContratos("direccion"))).toMatchObject({ ok: false, error: "sin_permiso" });
    expect(await hacer({ accion: "quitarPlantilla", revision: 2, pais: "col", edad: "men", lugar: BOG })).toMatchObject({ ok: true });
  });
  it("abrir WhatsApp queda anotado, también si lo hace un monitor", async () => {
    await leer();
    expect(await hacer({ accion: "whatsapp", id: id(3) }, MONITOR, SOLO_COL)).toMatchObject({ ok: true });
    expect(mundo.notas).toMatchObject([{ de: id(3), texto: "Abrió WhatsApp con un recordatorio: sin empezar.", por: "Ana Gómez" }]);
    expect(await hacer({ accion: "whatsapp", id: id(4) })).toMatchObject({ ok: false });
  });
});

describe("A quién se le escribe", () => {
  it("nunca a quien ya firmó; al acudiente, con el correo del contrato", async () => {
    expect(await hacer({ accion: "plantilla", revision: 0, valor: { pais: "col", edad: "may", lugar: "", url: "https://app.zapsign.com.br/verificar/doc/may" } })).toMatchObject({ ok: true });
    const [a, b] = [adulto(1), menor(2)];
    Z.firmar(b); await leer();
    const c = await contexto(fuente, TODO), a_ = (g: GrupoCorreo) => destinatarios(c, g).lista.map((x) => num(x.p.id));
    expect([a_("si"), a_("rec"), a_("una"), a_("acu")]).toEqual([[3], [1, 3], [2], [2]]);
    expect(destinatarios(c, "rec").fuera.map((x) => [x.motivo, x.personas.length])).toEqual([["Ya firmaron, solo falta su acudiente", 1], ["Falta la plantilla de su país o ciudad", 1]]);
    const de = (g: GrupoCorreo, n: number) => destinatarios(c, g).lista.find((x) => x.p.id === id(n))!;
    expect(de("acu", 2).acudiente).toEqual({ nombre: "Madre2 Apellido", correo: "m2@ejemplo.org" });
    expect(await antesDeEscribir(c, "acu", de("acu", 2))).toEqual({ enlace: `https://app.zapsign.com.br/verificar/${b}-2` });
    expect(await antesDeEscribir(c, "rec", de("rec", 1))).toEqual({ enlace: `https://app.zapsign.com.br/verificar/${a}-1` });
    expect(await antesDeEscribir(c, "rec", de("rec", 3))).toEqual({ enlace: "https://app.zapsign.com.br/verificar/doc/may" });
    // Firmaron entre la última lectura y el envío.
    Z.firmar(a); Z.firmar(b, "acudiente");
    expect([await antesDeEscribir(c, "rec", de("rec", 1)), await antesDeEscribir(c, "acu", de("acu", 2)), await antesDeEscribir(c, "una", de("una", 2))]).toEqual([null, null, null]);
    Z.estado.caido = true;
    expect(await antesDeEscribir(c, "acu", de("acu", 2))).toEqual({ falla: "ZapSign no respondió" });
  });
});

describe("Pantallas y permisos", () => {
  // Las listas de la ciudad se piden aparte: se resuelven antes de dibujar.
  const resolver = async (x: unknown): Promise<unknown> => {
    if (Array.isArray(x)) return Promise.all(x.map(resolver));
    if (!x || typeof x !== "object" || !("props" in x)) return x;
    const e = x as { type: unknown; props: Record<string, unknown> };
    if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resolver(await (e.type as (p: object) => Promise<unknown>)(e.props));
    return { ...x, props: Object.fromEntries(await Promise.all(Object.entries(e.props).map(async ([k, v]) => [k, await resolver(v)] as const))) };
  };
  const pinta = async (q: Record<string, string>, rol: Rol = "admin", alcance: typeof SOLO_COL = TODO as never) => renderToStaticMarkup((await resolver(await Contratos({ fuente, alcance, filtros: leerFiltros(q), permisos: permisosContratos(rol), yo: "Ana Gómez" }))) as never).replace(/\u00a0/g, " ");
  it("todas las ciudades, una ciudad y la lista de espera", async () => {
    Z.firmar(menor(2)); Z.llenar({ documento: "77", nombre: "Alguien Más" }); await leer();
    const todas = await pinta({});
    for (const t of ["Conectado a ZapSign", "Faltan 4 plantillas", "1 documento de ZapSign sin reconocer", "0 de 4", "1 con una firma", "Quito", "En firma", "Recordar por correo"]) expect(todas).toContain(t);
    const una = await pinta({ ciudad: BOG });
    for (const t of ["Madre2 Apellido", "Falta la firma de su acudiente", "Sin seguimiento", "Falta una firma", "Volver a todas las ciudades"]) expect(una).toContain(t);
    expect(await pinta({ ciudad: BOG, estado: "una" })).not.toContain("Nombre3");
    expect(await pinta({ ciudad: BOG, q: "madre2" })).toContain("Nombre2");
    expect(await pinta({ ciudad: BOG, q: "nadie" })).toContain("Nada coincide con tu búsqueda");
    const espera = await pinta({ ciudad: BOG, tab: "esp" });
    for (const t of ["Primera", "Nombre4", "79"]) expect(espera).toContain(t);
    expect(await pinta({ ciudad: BOG, tab: "esp" }, "coordinador", SOLO_COL)).not.toContain(">79<");
    expect(await pinta({}, "coordinador", SOLO_COL)).not.toContain("Quito");
  });
  it("un monitor escribe y anota, pero no mueve cupos ni ve documentos sin reconocer", async () => {
    Z.llenar({ documento: "77", nombre: "Alguien Más", ciudad: "Bogotá D.C." }); await leer();
    const h = await pinta({ ciudad: BOG }, "lector", SOLO_COL);
    expect(h).toContain("Escribir por WhatsApp a Nombre3");
    for (const t of ["Plantillas", "sin reconocer", "Pasar el cupo", "Abrir ZapSign", "Recordar por correo"]) expect(h).not.toContain(t);
  });
  it("sin clave, sin respuesta y sin ciudades", async () => {
    await leer(); Z.estado.caido = true; await actualizar(fuente, Date.now() + 5);
    expect(await pinta({})).toContain("ZapSign no responde");
    delete env.ZAPSIGN_TOKEN; reiniciarEntorno();
    const h = await pinta({});
    expect(h).toContain("ZapSign todavía no está conectado");
    expect(h).not.toContain("Recordar por correo");
    mundo.hasta = "2020-01-01";
    for (const t of [await pinta({}), await pinta({ ciudad: BOG })]) { expect(t).toContain("El panel no sabe quién alcanzó a firmar"); expect(t).toContain("Sin datos"); for (const n of ["Se venció la", "por pasar</b>", "Cupos por pasar"]) expect(t).not.toContain(n); }
    mundo.ciudades = [];
    expect(await pinta({})).toContain("Todavía no hay ciudades confirmadas");
  });
  it("la ruta pide sesión y permiso, y deja constancia de lo que se intentó", async () => {
    const pedido = (cuerpo: object, cookie = "", origin = "http://localhost") => api(new Request("http://localhost/api/admin/seleccion/contratos", { method: "POST", body: JSON.stringify(cuerpo), headers: { host: "localhost", origin, "content-type": "application/json", cookie } }));
    const entrar = async (rol: Rol) => { const r = await crearUsuario({ usuario: `con.${rol}`, correo: `con.${rol}@tocaunavida.org`, nombre: "Prueba", rol, paises: rol === "admin" ? [] : ["col"], clave: "Temporal-de-prueba-1" }, "pruebas"); if (!r.ok) throw new Error(JSON.stringify(r)); const s = await iniciarSesion({ usuario: `con.${rol}`, clave: "Temporal-de-prueba-1" }, { ip: "10.0.0.1" }); if (!s.ok || !("token" in s)) throw new Error("sin sesión"); return `${nombreCookie()}=${s.token}`; };
    const guarda = { accion: "plantilla", revision: 0, valor: { pais: "col", edad: "may", lugar: "", url: "https://app.zapsign.com.br/verificar/doc/x" } };
    expect((await pedido(guarda)).status).toBe(401);
    const [admin, lector] = [await entrar("admin"), await entrar("lector")];
    expect((await pedido(guarda, admin, "https://otro.com")).status).toBe(403);
    expect((await pedido({ accion: "borrar" }, admin)).status).toBe(400);
    expect((await pedido({ ...guarda, valor: { ...guarda.valor, url: "https://otro.com/x" } }, admin)).status).toBe(400);
    expect((await pedido(guarda, lector)).status).toBe(403);
    expect((await pedido(guarda, admin)).status).toBe(200);
    expect((await (await getDb()).collection(COL_AUDITORIA).find({ accion: /^contratos/ }).toArray()).map((x) => x.accion)).toEqual(["contratos_denegado", "contratos_plantilla"]);
  });
});
