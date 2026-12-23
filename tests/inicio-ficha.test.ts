// «Inicio» (fase actual, tareas y cifras por ciudad) y ficha de cada persona: corregir datos, comentarios, correos y recorrido.
// MongoDB en memoria y correo simulado. Todos los datos son falsos.
import { ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { correoEn, datosFicha } from "@/app/_datos/ficha";
import { datosInicio } from "@/app/_datos/inicio";
import { inscripciones, personas } from "@/app/_datos/personas";
import { POST as comentar } from "@/app/api/admin/inscritos/[id]/comentarios/route";
import { POST as reenviar } from "@/app/api/admin/inscritos/[id]/correo/route";
import { PUT as editar } from "@/app/api/admin/inscritos/[id]/route";
import { POST as login } from "@/app/api/auth/login/route";
import { alcanceDe } from "@/modules/auth/permisos";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario, verificarSesion, type UsuarioSesion } from "@/modules/auth/service";
import { COL_COMENTARIOS, leerComentarios } from "@/modules/ficha/comentarios";
import Ficha from "@/modules/ficha/components/Ficha";
import { enlaceFicha, leerFicha, type Pestana } from "@/modules/ficha/config";
import { chipDe } from "@/modules/ficha/textos";
import { armarInicio, tiempo, type DatosInicio } from "@/modules/inicio/armar";
import Inicio from "@/modules/inicio/Inicio";
import { COL_CORREOS } from "@/modules/inscripcion/correo/repository";
import { listarInscritos } from "@/modules/inscripcion/panel/consultas";
import { corregirCorreo } from "@/modules/inscripcion/panel/editar";
import { leerFiltros } from "@/modules/inscripcion/panel/filtros";
import { COLECCION, type Inscripcion } from "@/modules/inscripcion/repository";
import { FASES } from "@/modules/paises/textos";
import { COL_FASE1, COL_RESULTADOS } from "@/modules/seleccion/fase1/repository";
import { confirmar, decidir, guardarAjustes, simular, verFase1 } from "@/modules/seleccion/fase1/service";
import { COL_PARTICIPANTES } from "@/modules/seleccion/participantes";
import { usarEspera } from "@/modules/inscripcion/correo/service";
import { reiniciarEntorno } from "@/shared/config/env";
import { FASES_INICIALES } from "@/shared/config/fases";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { usarNotificador, type Correo } from "@/shared/notificaciones/notificador";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

// ---------- Inicio: la regla, sin base de datos ----------
const en = (t: string) => Date.parse(`${t}-05:00`);
const LUGARES = [{ id: "col|bogota", pais: "col", nombre: "Bogotá" }, { id: "col|cali", pais: "col", nombre: "Cali" }, { id: "uy|paysandu", pais: "uy", nombre: "Paysandú" }, { id: "uy|otra", pais: "uy", nombre: "Otra ciudad" }] as const;
const ADMIN = { fase1: true, fase2: true, accesos: true, correos: true, paises: true, duplicados: true };
const LECTOR = { fase1: false, fase2: false, accesos: false, correos: false, paises: false, duplicados: false };
type Extra = Partial<DatosInicio>;
const cerrado = PAISES.map((pais) => ({ pais, fase: "cerrada" as const, programacion: { modo: "programada" as const, abre: "2027-01-15T00:00", cierra: "2027-02-15T23:59" } }));
const base = (extra: Extra = {}): DatosInicio => ({
  ahora: en("2027-02-16T10:00:00"), puede: ADMIN, lugares: LUGARES, inscritos: { "col|bogota": 1200, "uy|paysandu": 300 }, paises: PAISES, programacion: cerrado as DatosInicio["programacion"], fases: FASES_INICIALES,
  fase1: { confirmada: "no", simulada: false, vieja: false, abiertos: [], lugares: {} }, fase2: null, correos: { fallidos: 0, pendientes: 0 }, duplicados: 0, ...extra,
});
const F1 = { "col|bogota": { total: 1200, pasan: 600 }, "uy|paysandu": { total: 300, pasan: 150 } };
const simulada = { confirmada: "no" as const, simulada: true, vieja: false, abiertos: [], lugares: F1 };
const confirmada = { ...simulada, confirmada: "si" as const };
const FASE2 = { confirmada: "no" as const, simulada: false, vieja: false, sinRegla: false, lugares: { "col|bogota": { completos: 300, pasan: 0 } }, sinAcceso: 0, porEnviar: 0, correosFallidos: 0, porRevisar: 0, faltanDos: {} };
const ids = (d: DatosInicio) => armarInicio(d).tareas.map((t) => t.id);

describe("Inicio: qué muestra según el momento", () => {
  it("antes de abrir, con las inscripciones abiertas y con un país sin fecha de cierre", () => {
    const programacion = PAISES.map((pais) => ({ pais, fase: pais === "uy" ? ("abierta" as const) : pais === "col" ? ("programada" as const) : ("pronto" as const), programacion: pais === "uy" ? { modo: "abierta" as const } : pais === "col" ? { modo: "programada" as const, abre: "2027-01-15T00:00", cierra: "2027-02-15T23:59" } : { modo: "pronto" as const } }));
    const d = base({ ahora: en("2026-12-23T10:00:00"), programacion: programacion as DatosInicio["programacion"], inscritos: { "uy|paysandu": 60 } }), v = armarInicio(d);
    expect(v.actual).toMatchObject({ nombre: "Inscripciones", estado: { texto: "En curso" }, hasta: "Sin fecha de cierre", hastaNota: "Uruguay", personas: 60 });
    expect(v.recorrido.map((x) => x.estado)).toEqual(["actual", "luego", "luego", "luego", "luego", "luego"]);
    expect(v.recorrido.slice(1).map((x) => x.personas)).toEqual([null, null, null, null, null]);
    expect(ids(d)).toEqual(["cierre-uy", "pronto"]);
    expect(armarInicio({ ...d, puede: LECTOR }).tareas).toEqual([]);
    expect(armarInicio({ ...d, inscritos: {}, programacion: d.programacion.filter((p) => p.pais === "col") })).toMatchObject({ actual: { nombre: "Las inscripciones todavía no abren" }, ciudades: null });
  });

  it("fase 1: simular, repetir y confirmar, solo cuando se puede", () => {
    expect(ids(base())).toEqual(["simular1"]);
    expect(ids(base({ fase1: { ...simulada, vieja: true } }))).toEqual(["simular1"]);
    const v = armarInicio(base({ fase1: simulada }));
    expect(v.actual.estado.texto).toBe("Falta confirmar");
    expect(v.tareas).toEqual([expect.objectContaining({ id: "confirmar1", href: "/admin/seleccion/fase-1?paso=3", detalle: "Con la última simulación pasarían 750 de 1.500 personas." })]);
    // Con un país abierto o sin los cuatro países no se puede confirmar: no se propone.
    expect(ids(base({ fase1: { ...simulada, abiertos: ["uy"] } }))).toEqual([]);
    expect(ids(base({ fase1: simulada, paises: ["uy"] }))).toEqual([]);
    expect(armarInicio(base({ fase1: { ...simulada, confirmada: "a_medias" } })).tareas[0]).toMatchObject({ id: "terminar1", tono: "mal" });
  });

  it("fase 2: avance, tareas en orden de urgencia y lo que ve quien solo consulta", () => {
    const d = base({ ahora: en("2027-02-19T10:00:00"), fase1: confirmada, fase2: { ...FASE2, sinAcceso: 2, porEnviar: 1, correosFallidos: 3, porRevisar: 4, faltanDos: { uy: 5, col: 9 } }, correos: { fallidos: 1, pendientes: 0 } }), v = armarInicio(d);
    expect(v.actual).toMatchObject({ nombre: "Fase 2: prueba y preguntas", estado: { texto: "En curso" }, hastaNota: "Quedan 3 días y 14 horas", personas: 750, personasNota: "De 1.500 inscritas" });
    expect(v.recorrido[1]).toMatchObject({ estado: "hecha", personas: 1500, nota: "750 no pasaron" });
    expect(v.recorrido[2]).toMatchObject({ estado: "actual", personas: 750, nota: "300 ya completaron" });
    expect(v.tareas.map((t) => [t.id, t.tono])).toEqual([["correos", "mal"], ["accesos-fallidos", "mal"], ["sin-acceso", "alerta"], ["por-enviar", "alerta"], ["revisar", "alerta"]]);
    expect(v.correos).toMatchObject({ total: 4 });
    expect(v.ciudades).toMatchObject({ parte: "Avance", vacias: ["Cali"], total: { nombre: "Total", cifras: [1500, 750, 300], parte: 40 } });
    expect(v.ciudades!.filas[0]).toMatchObject({ nombre: "Bogotá", cifras: [1200, 600, 300], parte: 50, href: "/admin/seleccion/fase-2?vista=seguimiento&pais=col&ciudad=col%7Cbogota" });
    const lector = armarInicio({ ...d, puede: LECTOR, paises: ["uy"], lugares: LUGARES.filter((l) => l.pais === "uy") });
    expect(lector.tareas).toEqual([expect.objectContaining({ id: "acompanar-uy", titulo: "Acompañar a 5 personas de Uruguay", href: "/admin/seleccion/fase-2?vista=seguimiento&avance=dos&pais=uy" })]);
    expect(lector.paises.map((p) => p.pais)).toEqual(["uy"]);
  });

  it("al terminar el plazo de la fase 2 pide simular y confirmar; ya confirmada, espera la siguiente", () => {
    const ahora = en("2027-02-23T00:00:00"), con = (x: Partial<Omit<typeof FASE2, "confirmada">> & { confirmada?: "no" | "si" }) => base({ ahora, fase1: confirmada, fase2: { ...FASE2, ...x } as DatosInicio["fase2"] });
    expect(armarInicio(con({})).actual).toMatchObject({ estado: { texto: "Falta confirmar" }, hastaNota: "El plazo ya pasó" });
    expect(ids(con({}))).toEqual(["simular2"]);
    expect(ids(con({ simulada: true, porRevisar: 1 }))).toEqual(["revisar"]);
    expect(ids(con({ simulada: true }))).toEqual(["confirmar2"]);
    const v = armarInicio(con({ simulada: true, confirmada: "si", lugares: { "col|bogota": { completos: 300, pasan: 100 } } }));
    expect(v.actual).toMatchObject({ nombre: "Fase 3: entrevistas", personas: 100, estado: { texto: "En curso" } });
    expect(v.ciudades).toMatchObject({ parte: "Siguen en el proceso", columnas: ["Inscritas", "Pasaron la fase 1", "Pasaron la fase 2"] });
  });

  it("tiempo que queda", () => {
    expect([tiempo(1000), tiempo(3_600_000), tiempo(86_400_000), tiempo(90_000_000), tiempo(180_000_000)]).toEqual(["Menos de una hora", "1 hora", "1 día", "1 día y 1 hora", "2 días y 2 horas"]);
  });
});

// ---------- Con base de datos ----------
const env = process.env as Record<string, string | undefined>, CLAVE = "Temporal-de-prueba-1";
const TODO = { paises: PAISES }, ANA = { id: "a", nombre: "Ana" }, fuentes = { inscripciones, personas };
let mongo: MongoMemoryServer, n = 0;
type Sesion = { cookie: string; u: UsuarioSesion };
let admin: Sesion, coord: Sesion, lector: Sesion;
let correos: Correo[] = [], falla = false;

const cabeceras = (cookie?: string, origin = "http://localhost") => ({ host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.71.0.${n++ % 250}`, ...(cookie ? { cookie } : {}) });
const pedido = (metodo: string, cuerpo: object, cookie?: string, origin?: string) => new Request("http://localhost/api/x", { method: metodo, body: JSON.stringify(cuerpo), headers: cabeceras(cookie, origin) });
async function sesion(rol: "admin" | "coordinador" | "lector"): Promise<Sesion> {
  const correo = `ficha.${rol}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `ficha.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  const cookie = /jc_sesion=[^;]*/.exec((await login(pedido("POST", { usuario: correo, clave: CLAVE }))).headers.get("set-cookie") ?? "")![0];
  return { cookie, u: (await verificarSesion(cookie.slice("jc_sesion=".length)))! };
}
const ACUDIENTE = { nombres: "Rosa", apellidos: "Díaz", relacion: "madre", telefono: "+573001112233", correo: "rosa@ejemplo.org" };
async function inscrita(pais: PaisSlug = "col", extra: Partial<Inscripcion> = {}): Promise<Inscripcion> {
  n++;
  const documento = String(1_010_000_000 + n), _id = new ObjectId();
  const doc = {
    _id, convocatoria: "jc-2027", pais, radicado: `JC27-CO-${String(n).padStart(8, "0")}`, nombres: "Luz", apellidos: "Marín", tipoDocumento: pais === "uy" ? "ci" : "cc", documento, claveDocumento: `cc:${documento}`, fechaNacimiento: "2004-05-05",
    correo: `luz${n}@ejemplo.org`, whatsapp: "+573000001000", telefonoAlterno: "+573000001001", direccion: "Calle 1 # 2-3", sede: { col: "bogota", ecu: "quito", pan: "panama", uy: "paysandu" }[pais], ciudad: "x", edad: 22, grado: "11",
    internet: true, genero: "secreto-genero", poblaciones: ["secreto-poblacion"], ingresos: "secreto-ingresos", alertas: [], origen: {}, creadoEn: new Date("2027-01-20T15:00:00Z"), versionAutorizacion: "v1", ...extra,
  } as unknown as Inscripcion;
  await (await getDb()).collection<Inscripcion>(COLECCION).insertOne(doc);
  return doc;
}
const leer = async (d: Inscripcion) => (await (await getDb()).collection<Inscripcion>(COLECCION).findOne({ _id: d._id }))!;
const p = (d: Inscripcion) => ({ params: Promise.resolve({ id: d._id!.toHexString() }) });
async function edita(d: Inscripcion, datos: object, edicion = 0, quien: Sesion | null = admin, origin?: string) {
  const r = await editar(pedido("PUT", { edicion, datos }, quien?.cookie, origin), p(d));
  return { status: r.status, json: await r.json() };
}
const comenta = async (d: Inscripcion, texto: string, quien: Sesion = coord) => (await comentar(pedido("POST", { texto }, quien.cookie), p(d))).status;
const envia = async (d: Inscripcion, tipo: string, quien: Sesion = admin) => { const r = await reenviar(pedido("POST", { tipo }, quien.cookie), p(d)); return { status: r.status, json: await r.json() }; };
const auditoria = async (accion: string) => (await (await getDb()).collection(COL_AUDITORIA).find({ accion }).toArray()).map((x) => x.detalle as string);
async function pagina(d: Inscripcion, ver: Pestana, quien: Sesion = admin) {
  const doc = await leer(d);
  return renderToStaticMarkup(Ficha({ ficha: await datosFicha(quien.u, doc), comentarios: await leerComentarios(d._id!.toHexString()), ver, de: "lista" }));
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "ficha", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48) });
  env.CONVOCATORIA_CONFIG = JSON.stringify(Object.fromEntries(PAISES.map((x) => [x, { estado: "cerrada" }])));
  reiniciarEntorno();
  usarEspera(async () => {});
  [admin, coord, lector] = [await sesion("admin"), await sesion("coordinador"), await sesion("lector")];
}, 120_000);
beforeEach(() => {
  correos = [];
  falla = false;
  usarNotificador({ activo: true, enviar: async (c) => { if (falla) return { ok: false, error: "Rechazado" }; correos.push(c); return { ok: true, messageId: "m" }; } });
});
afterEach(async () => {
  const db = await getDb();
  await Promise.all([COLECCION, COL_CORREOS, COL_COMENTARIOS, COL_AUDITORIA, COL_FASE1, COL_RESULTADOS, COL_PARTICIPANTES, "rateLimits"].map((c) => db.collection(c).deleteMany({})));
});
afterAll(async () => {
  usarNotificador(undefined);
  usarEspera(undefined);
  delete env.CONVOCATORIA_CONFIG;
  await cerrarDb();
  await mongo?.stop();
});

describe("Editar datos", () => {
  it("guarda normalizado, conserva lo anterior con quién y cuándo, y la auditoría no lleva los datos", async () => {
    const d = await inscrita();
    expect(await edita(d, { nombres: "  luz   elena ", correo: "NUEVO@Ejemplo.org", whatsapp: "300 000 2000", apellidos: "Marín" })).toEqual({ status: 200, json: { ok: true, campos: ["nombres", "correo", "whatsapp"] } });
    const x = await leer(d);
    expect(x).toMatchObject({ nombres: "Luz Elena", correo: "nuevo@ejemplo.org", whatsapp: "+573000002000", edicion: 1, grado: "11" });
    expect(x.cambios!.map((c) => [c.campo, c.antes, c.por])).toEqual([["nombres", "Luz", "Persona admin"], ["correo", d.correo, "Persona admin"], ["whatsapp", "+573000001000", "Persona admin"]]);
    expect(await auditoria("inscrito_editado")).toEqual([`${d.radicado}; nombres, correo, whatsapp`]);
    expect(correoEn(x, 0)).toBe(d.correo);
    expect(correoEn(x, Date.now() + 1000)).toBe("nuevo@ejemplo.org");
  });

  it("solo Administración, desde la misma página y sin tocar respuestas del formulario", async () => {
    const d = await inscrita("uy");
    expect((await edita(d, { nombres: "Otra" }, 0, coord)).status).toBe(403);
    expect((await edita(d, { nombres: "Otra" }, 0, lector)).status).toBe(403);
    expect((await edita(d, { nombres: "Otra" }, 0, null)).status).toBe(401);
    expect((await edita(d, { nombres: "Otra" }, 0, admin, "https://otro.org")).status).toBe(403);
    expect((await edita(d, { grado: "6" })).status).toBe(400);
    expect((await edita(d, { documento: { $ne: "" } })).status).toBe(400);
    expect(await leer(d)).toEqual(d);
    expect(await auditoria("inscrito_denegado")).toHaveLength(2);
  });

  it("explica los datos inválidos, el documento repetido y el cambio hecho a la vez por otra persona", async () => {
    const d = await inscrita(), otra = await inscrita();
    const mal = await edita(d, { correo: "sin arroba", nombres: "", whatsapp: "12" });
    expect(mal.status).toBe(400);
    expect(Object.keys(mal.json.errores).sort()).toEqual(["correo", "nombres", "whatsapp"]);
    expect(mal.json.errores.nombres).toBe("Este dato es obligatorio.");
    expect((await edita(d, { documento: otra.documento })).json.errores).toEqual({ documento: "Otra inscripción de este país ya tiene este documento." });
    expect((await edita(d, { nombres: "Ana" })).status).toBe(200);
    expect((await edita(d, { nombres: "Eva" })).status).toBe(409);
    expect((await edita(d, { nombres: "Eva" }, 1)).status).toBe(200);
    expect((await leer(d)).nombres).toBe("Eva");
  });

  it("corrige los datos del acudiente, y no los inventa si no hay", async () => {
    const menor = await inscrita("col", { fechaNacimiento: "2010-05-05", edad: 16, tipoDocumento: "ti", acudiente: ACUDIENTE } as Partial<Inscripcion>), mayor = await inscrita();
    expect((await edita(menor, { acudienteTelefono: "3009998877", acudienteNombres: "Rosa María" })).status).toBe(200);
    expect((await leer(menor)).acudiente).toEqual({ ...ACUDIENTE, nombres: "Rosa María", telefono: "+573009998877" });
    expect((await edita(mayor, { acudienteNombres: "Rosa" })).json).toEqual({ ok: true, campos: [] });
    expect((await leer(mayor)).acudiente).toBeUndefined();
  });

  it("al compartir correo con otra inscripción queda la alerta, y se quita al corregirlo", async () => {
    const a = await inscrita(), b = await inscrita();
    await edita(b, { correo: a.correo });
    expect((await leer(b)).alertas.map((x) => x.codigo)).toEqual(["correo_repetido"]);
    expect(await corregirCorreo(b._id!.toHexString(), "propio@ejemplo.org", ANA)).toBe(true);
    expect(await leer(b)).toMatchObject({ correo: "propio@ejemplo.org", alertas: [], edicion: 2 });
  });
});

describe("Comentarios", () => {
  it("cada rol comenta en sus países; el texto se muestra sin interpretarse", async () => {
    const uy = await inscrita("uy"), col = await inscrita("col");
    expect([await comenta(uy, "Le escribí <b>hoy</b>"), await comenta(uy, "Contestó", lector), await comenta(col, "x"), await comenta(uy, "   "), await comenta(uy, "a".repeat(1001))]).toEqual([201, 201, 404, 400, 400]);
    expect((await leerComentarios(uy._id!.toHexString())).map((c) => [c.texto, c.por])).toEqual([["Contestó", "Persona lector"], ["Le escribí <b>hoy</b>", "Persona coordinador"]]);
    const h = await pagina(uy, "comentarios", coord);
    expect(h).toContain("&lt;b&gt;hoy");
    expect(await auditoria("inscrito_comentado")).toEqual([uy.radicado, uy.radicado]);
  });
});

describe("Correos", () => {
  it("envía otra vez a la dirección de hoy; solo Administración", async () => {
    const d = await inscrita("uy");
    expect((await envia(d, "confirmacion", coord)).status).toBe(403);
    await edita(d, { correo: "corregido@ejemplo.org" });
    expect((await envia(d, "confirmacion")).status).toBe(200);
    expect(correos.map((c) => c.para)).toEqual(["corregido@ejemplo.org"]);
    expect((await envia(d, "confirmacion_adulto")).status).toBe(409);
    expect((await envia(d, "otro")).status).toBe(400);
    expect(await auditoria("inscrito_correo")).toEqual([`${d.radicado}; confirmacion; enviado`]);
  });

  it("si no sale lo dice, y la persona aparece en el filtro de Inscritos y en Inicio", async () => {
    const d = await inscrita("uy");
    await inscrita("uy");
    falla = true;
    expect((await envia(d, "confirmacion")).status).toBe(503);
    expect((await listarInscritos(alcanceDe(coord.u), leerFiltros({ correo: "fallido" }))).total).toBe(1);
    expect(await pagina(d, "correos")).toContain("No salió");
    expect((await datosInicio(admin.u)).tareas[0]).toMatchObject({ id: "correos", titulo: "Revisar 1 correo que no salió" });
    expect((await datosInicio(coord.u)).tareas.map((t) => t.id)).not.toContain("correos");
  });

  it("sin configuración de correo no cambia el registro del envío anterior", async () => {
    const d = await inscrita();
    await envia(d, "confirmacion");
    usarNotificador({ activo: false, enviar: async () => ({ ok: false, error: "" }) });
    expect((await envia(d, "confirmacion")).status).toBe(503);
    expect(await (await getDb()).collection(COL_CORREOS).findOne({ inscripcionId: d._id })).toMatchObject({ estado: "enviado" });
  });
});

describe("La ficha", () => {
  it("cada pestaña según el rol: datos sensibles, edición y cambios", async () => {
    const d = await inscrita("uy", { acudiente: ACUDIENTE } as Partial<Inscripcion>);
    await edita(d, { nombres: "Lucía" });
    const a = await pagina(d, "datos"), c = await pagina(d, "datos", coord);
    expect(a).toContain("Editar datos");
    expect(a).toContain("Datos corregidos");
    expect(a).toContain("Escríbele también a su acudiente");
    expect(c).not.toMatch(/Editar datos|Datos corregidos|secreto-/);
    expect(c).toContain("Dato reservado");
    for (const [ver, t] of [["fase2", "Todavía no está en la fase 2"], ["entrevista", "Las entrevistas van del 23 feb al 5 mar 2027."], ["contrato", "Todavía no tiene contrato"], ["comentarios", "Nadie ha comentado"], ["correos", "Sin registro"]] as const) expect(await pagina(d, ver, coord)).toContain(t);
  });

  it("no dice si pasa hasta confirmar; después muestra quién pasó, quién no y por qué", async () => {
    const si = await inscrita("uy"), no = await inscrita("uy"), id = no._id!.toHexString();
    const cuando = en("2027-02-16T10:00:00"), revision = async () => (await verFase1(fuentes, TODO, cuando)).vista.revision;
    const internet = { id: "k1", grupo: "debe" as const, pregunta: "internet", nombre: "Acceso a internet", condicion: { tipo: "opciones" as const, opciones: ["si"] }, puntos: 0, activo: true };
    expect(await guardarAjustes(fuentes, TODO, ANA, await revision(), { criterios: [internet], minimo: 0, estimado: {} })).toMatchObject({ ok: true });
    expect(await simular(fuentes, ANA, await revision())).toMatchObject({ ok: true });
    expect(await decidir(TODO, ANA, { inscripcion: id, pasa: false, motivo: "No vive en el país" })).toMatchObject({ ok: true });
    expect(await pagina(no, "datos")).not.toContain("No pasa");
    expect(await confirmar(fuentes, TODO, ANA, await revision(), new Date(cuando))).toMatchObject({ ok: true });
    const h = await pagina(no, "fase2");
    expect(h).toContain("No pasó la fase 1");
    expect(h).toContain("Cambiado a mano: No vive en el país. Lo decidió Ana");
    expect(h).toContain("Salió en la fase 1, así que no llegó hasta aquí.");
    const b = await pagina(si, "fase2");
    expect(b).toContain("Todavía no se ha creado.");
    expect(b).not.toContain("Su participación terminó");
  });

  it("estado junto al nombre, pestañas y enlaces", () => {
    const paso = (nombre: string, estado: "ok" | "curso" | "espera") => ({ id: "x", nombre, estado, resultado: "" });
    expect([chipDe(null, null), chipDe(paso("Fase 1", "ok"), null), chipDe(paso("Fase 2", "curso"), null), chipDe(paso("Selección final", "espera"), null), chipDe(null, { fase: "la fase 2", motivo: "", quien: "", fecha: "" })].map((c) => c.texto))
      .toEqual(["Inscripción enviada", "Pasó la fase 1", "En la fase 2", "En la fase «Selección final»", "No pasó la fase 2"]);
    expect(leerFicha({ ver: "correos", de: "f2" })).toEqual({ ver: "correos", de: "f2" });
    expect(leerFicha({ ver: "<x>", de: ["https://otro.org"] })).toEqual({ ver: "datos", de: "lista" });
    expect([enlaceFicha("1", "datos", "lista"), enlaceFicha("1", "correos", "f1")]).toEqual(["/admin/inscritos/1", "/admin/inscritos/1?ver=correos&de=f1"]);
  });
});

it("Inicio con datos reales de la base: cada quien ve sus países", async () => {
  await inscrita("uy");
  await inscrita("col");
  const a = await datosInicio(admin.u), c = await datosInicio(coord.u);
  expect([a.actual.personas, c.actual.personas]).toEqual([2, 1]);
  expect(c.ciudades!.filas.map((f) => f.nombre)).toEqual(["Paysandú"]);
  const h = renderToStaticMarkup(Inicio({ nombre: "Persona", vista: c, administra: false, estados: FASES }));
  expect(h).toContain("Paysandú");
  expect(h).not.toMatch(/Bogotá<|\/admin\/paises/);
});
