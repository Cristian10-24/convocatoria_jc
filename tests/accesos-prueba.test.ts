// Accesos a la prueba de la fase 2: quién sale en la lista, qué filas entran, cifrado, permisos y deshacer.
// MongoDB en memoria. Todos los datos son falsos.
import ExcelJS from "exceljs";
import { ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fuentesFase2 as fuentes } from "@/app/_datos/fase2panel";
import { personas } from "@/app/_datos/personas";
import { POST as cargar } from "@/app/api/admin/seleccion/accesos/route";
import { POST as verUno } from "@/app/api/admin/seleccion/accesos/[id]/route";
import { POST as deshacer } from "@/app/api/admin/seleccion/accesos/deshacer/route";
import { GET as lista } from "@/app/api/admin/seleccion/accesos/lista/route";
import { POST as login } from "@/app/api/auth/login/route";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import { COL_DUPLICADOS, guardarDecision } from "@/modules/inscripcion/panel/decisiones";
import { COLECCION } from "@/modules/inscripcion/repository";
import { leerTabla, relacionSugerida } from "@/modules/seleccion/accesos/archivo";
import { enlaceValido } from "@/modules/seleccion/accesos/config";
import { leerFiltrosAccesos } from "@/modules/seleccion/accesos/filtros";
import { COL_ACCESOS, COL_DESCARGAS, COL_IMPORTACIONES } from "@/modules/seleccion/accesos/repository";
import { listarAccesos } from "@/modules/seleccion/accesos/service";
import { leerFiltrosFase2 } from "@/modules/seleccion/fase2/filtros";
import { cifrarAcceso, descifrarAcceso, hayClave } from "@/modules/seleccion/cifrado";
import Fase2 from "@/modules/seleccion/components/Fase2";
import { COL_PARTICIPANTES, pasarAFase } from "@/modules/seleccion/participantes";
import type { Alcance } from "@/modules/seleccion/tipos";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const env = process.env as Record<string, string | undefined>;
const CLAVE = "Temporal-de-prueba-1";
const LLAVE = Buffer.alloc(32, 7).toString("base64");
const TODO = { paises: PAISES };
const URL_PRUEBA = "https://prueba.ejemplo.org";
const RELACION = { numero: 0, usuario: 1, clave: 2, enlace: 3 };
const BASE = "http://localhost/api/admin/seleccion/accesos";
let mongo: MongoMemoryServer;
let n = 0;
let admin = "", coordinador = "";

type Inscrita = { id: string; radicado: string };
async function inscrita(pais: PaisSlug = "col", extra: Record<string, unknown> = {}, pasa = true): Promise<Inscrita> {
  n++;
  const _id = new ObjectId(), radicado = `JC27-CO-${String(n).padStart(8, "0")}`;
  await (await getDb()).collection(COLECCION).insertOne({
    _id, convocatoria: "jc-2027", pais, radicado, nombres: `Nombre ${n}`, apellidos: "Prueba", fechaNacimiento: "2006-05-05", correo: `p${n}@ejemplo.org`, whatsapp: "+573000001000",
    tipoDocumento: "cc", documento: String(7_000_000 + n), sede: "x", ciudad: "x", edad: 20, alertas: [], creadoEn: new Date(), genero: "secreto-genero", poblaciones: ["secreto-poblacion"], ...extra,
  });
  if (pasa) await pasarAFase(2, [_id.toHexString()]);
  return { id: _id.toHexString(), radicado };
}
const marcarRepetida = (repetida: Inscrita, conserva: Inscrita) =>
  guardarDecision({ ancla: conserva.id, version: 1, ids: [conserva.id, repetida.id], tipo: "misma", personas: [{ ids: [conserva.id, repetida.id], conserva: conserva.id }], por: "Ana", usuarioId: "a", creadoEn: new Date() });

/** Pestaña «Accesos» de la fase 2, con todos los permisos o con ninguno. */
async function pantalla(alcance: Alcance, puede: boolean) {
  const { type, props } = await Fase2({ fuentes, alcance, filtros: leerFiltrosFase2({ vista: "accesos" }), accesos: leerFiltrosAccesos({}), permisos: { gestiona: puede, archivos: puede, exporta: puede } }) as { type: (p: unknown) => Promise<ReactElement>; props: unknown };
  return type(props);
}

const cabeceras = (cookie?: string, origin = "http://localhost") => ({ host: "localhost", origin, "x-real-ip": `10.62.0.${n++ % 250}`, ...(cookie ? { cookie } : {}) });
async function sesionDe(rol: "admin" | "coordinador") {
  const correo = `accesos.${rol}@tocaunavida.org`;
  const r = await crearUsuario({ usuario: `accesos.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
  if (!r.ok) throw new Error(JSON.stringify(r));
  const res = await login(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify({ usuario: correo, clave: CLAVE }), headers: { ...cabeceras(), "content-type": "application/json" } }));
  return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
}
type Fila = [string, string, string, string?];
const csv = (filas: Fila[]) => `Número de inscripción;Usuario;Contraseña;Enlace\r\n${filas.map(([a, b, c, d = URL_PRUEBA]) => [a, b, c, d].join(";")).join("\r\n")}\r\n`;
async function enviar(contenido: string | Buffer, campos: Record<string, string>, { cookie = admin, origin, nombre = "accesos.csv" }: { cookie?: string; origin?: string; nombre?: string } = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  f.set("archivo", new File([typeof contenido === "string" ? contenido : new Uint8Array(contenido)], nombre));
  const res = await cargar(new Request(BASE, { method: "POST", body: f, headers: cabeceras(cookie, origin) }));
  return { status: res.status, json: await res.json() };
}
const relacion = JSON.stringify(RELACION);
const revisar = async (filas: Fila[], ya = "dejar") => (await enviar(csv(filas), { paso: "revisar", relacion, ya })).json;
async function importar(filas: Fila[], ya = "dejar") {
  const r = await revisar(filas, ya);
  return enviar(csv(filas), { paso: "importar", relacion, ya, huella: r.huella });
}
const ver = async (id: string, cookie = admin) => {
  const res = await verUno(new Request(`${BASE}/${id}`, { method: "POST", headers: cabeceras(cookie) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json() };
};
const quitar = async (id: string, cookie = admin) => (await deshacer(new Request(`${BASE}/deshacer`, { method: "POST", body: JSON.stringify({ id }), headers: { ...cabeceras(cookie), "content-type": "application/json" } }))).status;
const bajar = (query: string, cookie = admin) => lista(new Request(`${BASE}/lista?${query}`, { headers: cabeceras(cookie) }));
const motivos = (r: { problemas: { motivo: string }[] }) => r.problemas.map((p) => p.motivo);
const auditoria = async (accion: string) => (await getDb()).collection(COL_AUDITORIA).find({ accion }).toArray();

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { NODE_ENV: "test", MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_accesos", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "secreto-de-prueba-de-al-menos-treinta-y-dos-caracteres", ACCESOS_CLAVE: LLAVE });
  reiniciarEntorno();
  [admin, coordinador] = [await sesionDe("admin"), await sesionDe("coordinador")];
});
afterEach(async () => {
  env.ACCESOS_CLAVE = LLAVE;
  reiniciarEntorno();
  for (const c of [COLECCION, COL_DUPLICADOS, COL_AUDITORIA, COL_PARTICIPANTES, COL_IMPORTACIONES, COL_ACCESOS, COL_DESCARGAS]) await (await getDb()).collection(c).deleteMany({});
});
afterAll(async () => {
  delete env.ACCESOS_CLAVE;
  await cerrarDb();
  await mongo?.stop();
});

describe("cifrado", () => {
  const c = { usuario: "ana", clave: "Ñandú;1", enlace: URL_PRUEBA };
  it("abre lo que cifró, y dos veces lo mismo no da el mismo texto", () => {
    const t = cifrarAcceso(c, "jc:1");
    expect(descifrarAcceso(t, "jc:1")).toEqual(c);
    expect(cifrarAcceso(c, "jc:1")).not.toBe(t);
    expect(t).not.toContain("ana");
  });
  it("no abre el acceso copiado a otra persona, alterado o cifrado con otra clave", () => {
    const t = cifrarAcceso(c, "jc:1");
    expect(() => descifrarAcceso(t, "jc:2")).toThrow();
    expect(() => descifrarAcceso(`${t.slice(0, -2)}${t.endsWith("AA") ? "BB" : "AA"}`, "jc:1")).toThrow();
    env.ACCESOS_CLAVE = Buffer.alloc(32, 8).toString("base64");
    reiniciarEntorno();
    expect(() => descifrarAcceso(t, "jc:1")).toThrow(/otra ACCESOS_CLAVE/);
  });
  it("sin clave, o con una corta, no se puede cargar nada", async () => {
    const a = await inscrita();
    for (const mala of [undefined, "", "corta", Buffer.alloc(16).toString("base64")]) {
      if (mala === undefined) delete env.ACCESOS_CLAVE; else env.ACCESOS_CLAVE = mala;
      reiniciarEntorno();
      expect(hayClave()).toBe(false);
      expect((await enviar(csv([[a.radicado, "u", "c"]]), { paso: "revisar", relacion, ya: "dejar" })).status).toBe(503);
    }
  });
});

describe("leer el archivo", () => {
  const leer = async (t: string | Buffer) => { const r = await leerTabla(Buffer.from(t as string)); if (!r.ok) throw new Error(r.error); return r.tabla; };
  const textos = (t: { filas: { celdas: { texto: string }[] }[] }) => t.filas.map((f) => f.celdas.map((c) => c.texto));
  it("CSV con punto y coma, coma, comillas, saltos dentro de una celda y tildes de Windows", async () => {
    expect(textos(await leer("\uFEFFa;b\r\n1;\"x;\"\"y\"\"\"\r\n\r\n2;z"))).toEqual([["1", 'x;"y"'], ["2", "z"]]);
    expect(textos(await leer("a,b\n1,\"dos\nlíneas\"\n"))).toEqual([["1", "dos\nlíneas"]]);
    expect((await leer(Buffer.from("Contraseña;b\n1;2", "latin1"))).columnas).toEqual(["Contraseña", "b"]);
  });
  it("rechaza lo que no es Excel ni CSV, los vacíos y los que no cierran comillas", async () => {
    for (const [t, error] of [[Buffer.from([0xd0, 0xcf, 0, 1]), "formato"], ["PK roto", "formato"], ["", "vacio"], ["a;b\n;\n", "vacio"], ['a;b\n"sin cerrar;1', "formato"]] as const)
      expect(await leerTabla(Buffer.from(t as string))).toEqual({ ok: false, error });
  });
  it("Excel: conserva textos y ceros, usa el resultado de las fórmulas y marca fechas y números largos", async () => {
    const libro = new ExcelJS.Workbook(), h = libro.addWorksheet("x");
    h.addRow(["Número", "Usuario", "Contraseña", "Enlace"]);
    h.addRow(["A", "007", 1234, { text: URL_PRUEBA, hyperlink: `${URL_PRUEBA}/` }]);
    h.addRow(["B", { formula: "A1", result: "por-formula" }, new Date("2027-01-02"), { richText: [{ text: "https://" }, { text: "x.org" }] }]);
    h.addRow(["C", 12345678901234567000, "x", "y"]);
    const { filas } = await leer(Buffer.from(await libro.xlsx.writeBuffer()));
    expect(filas[0]!.celdas.map((c) => c.texto)).toEqual(["A", "007", "1234", URL_PRUEBA]);
    expect(filas[1]!.celdas[1]).toEqual({ texto: "por-formula" });
    expect(filas[1]!.celdas[2]!.alterada).toMatch(/fecha/);
    expect(filas[1]!.celdas[3]!.texto).toBe("https://x.org");
    expect(filas[2]!.celdas[1]!.alterada).toMatch(/número largo/);
  });
  it("reconoce las columnas por su título y solo acepta enlaces https", () => {
    expect(relacionSugerida(["Número de inscripción", "Nombres", "Correo", "Usuario", "Contraseña", "Enlace"])).toEqual({ numero: 0, usuario: 3, clave: 4, enlace: 5 });
    expect(relacionSugerida(["a"])).toEqual({ numero: -1, usuario: -1, clave: -1, enlace: -1 });
    expect(["https://a.org/x?y=1", "http://a.org", "javascript:alert(1)", "https://u:c@a.org", "https://a", "a.org", "https://a.org b"].map(enlaceValido)).toEqual([true, false, false, false, false, false, false]);
  });
});

describe("revisar", () => {
  it("explica cada fila que no entra y deja pasar solo las seguras", async () => {
    const [a, b, c, d, e, f, g, rep] = [await inscrita(), await inscrita(), await inscrita(), await inscrita(), await inscrita(), await inscrita(), await inscrita(), await inscrita()];
    const fuera = await inscrita("col", {}, false);
    await marcarRepetida(rep, a);
    const r = await revisar([
      [` ${a.radicado.toLowerCase()} `, "u-a", "c"], ["JC27-CO-NOEXISTE", "u1", "c"], [fuera.radicado, "u2", "c"], [rep.radicado, "u3", "c"],
      [b.radicado, "u4", "c"], [b.radicado, "u5", "c"], [c.radicado, "Igual", "c"], [d.radicado, "igual", "c"],
      [e.radicado, "", "c"], [f.radicado, "u6", ""], [g.radicado, "u7", "c", "http://prueba.ejemplo.org"], ["", "u8", "c"],
    ]);
    expect(r).toMatchObject({ total: 12, correctas: 1, conservan: 0, cambian: 0, seguiranSin: 6 });
    expect(motivos(r)).toEqual([
      "Ese número de inscripción no existe", "La persona no está en la fase 2", "Está marcada como «Repetida»", "La misma persona está en la fila 7", "La misma persona está en la fila 6",
      "El mismo usuario está en la fila 9", "El mismo usuario está en la fila 8", "No trae usuario", "No trae contraseña", "El enlace no es válido: debe empezar por https://", "No trae número de inscripción",
    ]);
  });
  it("un solo enlace para todas; columnas repetidas, ausentes o un enlace inseguro se rechazan", async () => {
    const a = await inscrita();
    const probar = (x: object) => enviar(csv([[a.radicado, "u", "c", ""]]), { paso: "revisar", relacion: JSON.stringify(x), ya: "dejar" });
    expect((await probar({ ...RELACION, enlace: null, url: URL_PRUEBA })).json.correctas).toBe(1);
    for (const mala of [{ ...RELACION, enlace: null, url: "http://x.org" }, { ...RELACION, enlace: null }, { ...RELACION, clave: 1 }, { ...RELACION, clave: 30 }]) expect((await probar(mala)).status).toBe(400);
  });
  it("la muestra tapa la contraseña, y revisar no guarda nada", async () => {
    const a = await inscrita();
    const filas: Fila[] = [[a.radicado, "u", "muy-secreta"]];
    const leido = await enviar(csv(filas), { paso: "leer" });
    expect(leido.json).toMatchObject({ sugerida: RELACION, filas: 1, muestra: [{ usuario: "u", clave: "••••••••" }] });
    expect(JSON.stringify([leido.json, await revisar(filas)])).not.toContain("muy-secreta");
    expect(await (await getDb()).collection(COL_IMPORTACIONES).countDocuments()).toBe(0);
  });
});

describe("importar y deshacer", () => {
  it("guarda cifrado, sin la contraseña en la base ni en los registros, y solo administración la ve", async () => {
    const a = await inscrita();
    expect(await importar([[a.radicado, "usuario-visible", "muy-secreta"]])).toMatchObject({ status: 200, json: { personas: 1, seguiranSin: 0 } });
    expect(await ver(a.id)).toEqual({ status: 200, json: { usuario: "usuario-visible", clave: "muy-secreta", enlace: URL_PRUEBA } });
    expect((await ver(a.id, coordinador)).status).toBe(403);
    const db = await getDb();
    const todo = JSON.stringify(await Promise.all((await db.listCollections().toArray()).map((c) => db.collection(c.name).find().toArray())));
    for (const s of ["usuario-visible", "muy-secreta"]) expect(todo).not.toContain(s);
    expect((await auditoria("acceso_visto")).map((x) => x.detalle)).toEqual([a.radicado]);
    expect(await auditoria("accesos_denegado")).toHaveLength(1);
    const pagina = renderToStaticMarkup(await pantalla(TODO, true));
    expect(pagina).toContain("Con acceso");
    for (const s of ["usuario-visible", "muy-secreta"]) expect(pagina).not.toContain(s);
  });
  it("quien ya tenía acceso lo conserva, salvo que se pida cambiarlo; deshacer devuelve el anterior", async () => {
    const [a, b] = [await inscrita(), await inscrita()];
    await importar([[a.radicado, "a1", "c1"]]);
    const filas: Fila[] = [[a.radicado, "a2", "c2"], [b.radicado, "b2", "c2"]];
    expect(await revisar(filas)).toMatchObject({ correctas: 1, conservan: 1, cambian: 0 });
    const { json } = await importar(filas, "cambiar");
    expect(json).toMatchObject({ personas: 2 });
    expect((await ver(a.id)).json.usuario).toBe("a2");
    expect(await quitar(json.id, coordinador)).toBe(403);
    expect(await quitar(json.id)).toBe(200);
    expect(await quitar(json.id)).toBe(409);
    expect((await ver(a.id)).json.usuario).toBe("a1");
    expect((await ver(b.id)).status).toBe(404);
    expect(await (await getDb()).collection(COL_ACCESOS).countDocuments()).toBe(1);
  });
  it("un usuario que ya es de otra persona no entra, salvo que esa persona reciba otro en el mismo archivo", async () => {
    const [a, b, c] = [await inscrita(), await inscrita(), await inscrita()];
    await importar([[a.radicado, "Uno", "c"], [b.radicado, "dos", "c"]]);
    expect(motivos(await revisar([[c.radicado, "uno", "c"]]))).toEqual(["Otra persona ya tiene ese usuario"]);
    expect((await revisar([[a.radicado, "dos", "c"], [b.radicado, "uno", "c"]], "cambiar")).correctas).toBe(2);
    // «b» no recibe el nuevo (sin contraseña): conserva «dos», así que «a» no lo puede tomar, y entonces «c» tampoco toma «uno».
    expect(motivos(await revisar([[a.radicado, "dos", "c"], [b.radicado, "tres", ""], [c.radicado, "uno", "c"]], "cambiar"))).toEqual(["Otra persona ya tiene ese usuario", "No trae contraseña", "Otra persona ya tiene ese usuario"]);
  });
  it("no importa si algo cambió desde la revisión, y dos importaciones a la vez no se pisan", async () => {
    const [a, b] = [await inscrita(), await inscrita()];
    const filas: Fila[] = [[a.radicado, "a", "c"], [b.radicado, "b", "c"]];
    const { huella } = await revisar(filas);
    const mandar = (contenido: string) => enviar(contenido, { paso: "importar", relacion, ya: "dejar", huella });
    expect((await mandar(csv([[a.radicado, "a", "otra"], [b.radicado, "b", "c"]]))).status).toBe(409);
    await marcarRepetida(b, a);
    expect((await mandar(csv(filas))).status).toBe(409);
    const nueva = (await revisar(filas)).huella;
    const juntas = await Promise.all([1, 2, 3].map(() => enviar(csv(filas), { paso: "importar", relacion, ya: "dejar", huella: nueva })));
    expect(juntas.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    expect(await (await getDb()).collection(COL_ACCESOS).countDocuments()).toBe(1);
  });
  it("una importación a medias no da acceso, bloquea unos minutos y después se descarta sola", async () => {
    const a = await inscrita();
    const _id = new ObjectId(), db = await getDb();
    await db.collection(COL_IMPORTACIONES).insertOne({ _id, convocatoria: "jc-2027", tipo: "accesos", numero: 1, estado: "preparando", archivo: "x", personas: 1, fuera: 0, por: "x", usuarioId: "x", creadoEn: new Date() });
    await db.collection(COL_ACCESOS).insertOne({ convocatoria: "jc-2027", importacion: _id, inscripcion: a.id, cifrado: "x", huellaUsuario: "x" });
    expect((await ver(a.id)).status).toBe(404);
    expect((await importar([[a.radicado, "a", "c"]])).status).toBe(409);
    await db.collection(COL_IMPORTACIONES).updateOne({ _id }, { $set: { creadoEn: new Date(Date.now() - 6 * 60_000) } });
    expect((await importar([[a.radicado, "a", "c"]])).status).toBe(200);
    expect(await db.collection(COL_ACCESOS).countDocuments()).toBe(1);
    expect((await ver(a.id)).json.usuario).toBe("a");
  });
  it("exige sesión, permiso, el mismo sitio y un archivo de tamaño razonable", async () => {
    const a = await inscrita(), t = csv([[a.radicado, "a", "c"]]);
    expect((await enviar(t, { paso: "leer" }, { cookie: "x=1" })).status).toBe(401);
    expect((await enviar(t, { paso: "leer" }, { cookie: coordinador })).status).toBe(403);
    expect((await enviar(t, { paso: "leer" }, { origin: "https://otro.org" })).status).toBe(403);
    expect((await enviar("a".repeat(4 * 1024 * 1024 + 1), { paso: "leer" })).status).toBe(413);
    expect((await enviar(t, { paso: "otro" })).status).toBe(400);
  });
});

describe("descargar la lista", () => {
  it("sin repetidas ni datos sociodemográficos, una fila por persona aunque compartan correo, y queda registrada", async () => {
    const [a, b, rep] = [await inscrita("col", { correo: "casa@ejemplo.org" }), await inscrita("col", { correo: "casa@ejemplo.org", nombres: "=1+1" }), await inscrita()];
    await inscrita("col", {}, false);
    await marcarRepetida(rep, a);
    const res = await bajar("formato=csv&datos=pais,genero");
    const texto = await res.text();
    const [cabeza, ...filas] = texto.trim().split("\r\n");
    expect(cabeza!.replace("\uFEFF", "")).toBe("Número de inscripción;Nombres;Apellidos;Correo;País;Usuario;Contraseña;Enlace");
    expect(filas.map((f) => f.split(";")[0]).sort()).toEqual([a.radicado, b.radicado]);
    expect(filas.every((f) => f.endsWith(";Colombia;;;"))).toBe(true);
    expect(texto).toContain("'=1+1");
    expect(texto).not.toContain("secreto");
    expect((await auditoria("exportacion"))[0]!.detalle).toBe("fase 2, lista para accesos; formato=csv; quienes=sin; filas=2; datos=pais");
    expect((await bajar("", coordinador)).status).toBe(403);
  });
  it("por defecto solo quienes no tienen acceso, y el mismo Excel se puede llenar y subir", async () => {
    const [a, b] = [await inscrita(), await inscrita()];
    await importar([[a.radicado, "a", "c"]]);
    const excel = async (q: string) => { const l = new ExcelJS.Workbook(); await l.xlsx.load(await (await bajar(q)).arrayBuffer()); return l; };
    expect((await excel("quienes=todas")).worksheets[0]!.actualRowCount).toBe(3);
    const libro = await excel("datos=ciudad"), h = libro.worksheets[0]!;
    expect(h.actualRowCount).toBe(2);
    expect(h.getRow(2).getCell(6).numFmt).toBe("@");
    ["b", "0012", URL_PRUEBA].forEach((v, i) => { h.getRow(2).getCell(6 + i).value = v; });
    const lleno = Buffer.from(await libro.xlsx.writeBuffer());
    const { sugerida } = (await enviar(lleno, { paso: "leer" }, { nombre: "x.xlsx" })).json;
    const campos = { relacion: JSON.stringify(sugerida), ya: "dejar" };
    const { huella } = (await enviar(lleno, { paso: "revisar", ...campos })).json;
    expect((await enviar(lleno, { paso: "importar", ...campos, huella })).status).toBe(200);
    expect((await ver(b.id)).json).toEqual({ usuario: "b", clave: "0012", enlace: URL_PRUEBA });
  });
});

describe("lista del panel", () => {
  it("cada quien ve solo sus países, con filtros y sin poder gestionar", async () => {
    const uy = await inscrita("uy", { nombres: "José" });
    const col = await inscrita("col");
    await importar([[uy.radicado, "u", "c"]]);
    const uruguay = await listarAccesos(personas, { paises: ["uy"] }, leerFiltrosAccesos({ pais: "col" }));
    expect(uruguay).toMatchObject({ enFase: 1, total: 0, cifras: { con: 1, sin: 0 } });
    expect((await listarAccesos(personas, TODO, leerFiltrosAccesos({ q: "jose", acceso: "con" }))).filas.map((f) => f.id)).toEqual([uy.id]);
    const pagina = renderToStaticMarkup(await pantalla({ paises: ["uy"] }, false));
    expect(pagina).toContain(uy.radicado);
    expect(pagina).not.toContain(col.radicado);
    for (const s of ["Descargar lista", "Subir accesos", "Ver el acceso"]) expect(pagina).not.toContain(s);
  });
});
