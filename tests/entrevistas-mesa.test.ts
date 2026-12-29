// La tabla del jurado en su navegador (sin conexión, dos pestañas, envíos que se cortan) y las hojas de papel. Sin red: el servidor
// de estas pruebas es el de verdad, con MongoDB en memoria, y la conexión se corta a propósito.
import { MongoMemoryServer } from "mongodb-memory-server";
import { inflateSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { anchoTexto, recortar } from "@/shared/pdf/pdf";
import { enviarSobrantes, Mesa, type Almacen, type Servidor } from "@/modules/entrevistas/cola";
import { configInicial, PUESTOS } from "@/modules/entrevistas/config";
import { altoFila, armarHoja, columnasDe, hojasDe, letraFila, PAGINA, UTIL } from "@/modules/entrevistas/hoja";
import { hacerJurado, verTabla, type AccionJurado } from "@/modules/entrevistas/jurado";
import { leerNotas } from "@/modules/entrevistas/repository";
import { pdfDeHojas } from "@/modules/entrevistas/pdf";
import { conJornada, DURANTE, FASE, fuente, id, jid, mundo } from "./entrevistas-datos";

let mongo: MongoMemoryServer;
const env = process.env as Record<string, string | undefined>, YO = jid(0);
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "mesa_test", SESSION_SECRET: "secreto-de-sesion-para-pruebas-0123456789", NODE_ENV: "test" });
  reiniciarEntorno();
});
afterAll(async () => { await cerrarDb(); await mongo?.stop(); });
beforeEach(async () => { const db = await getDb(); await Promise.all(["ent_agenda", "ent_notas", "ent_puestos"].map((c) => db.collection(c).deleteMany({}))); mundo.gente = []; });

class Memoria implements Almacen {
  m = new Map<string, string>(); lleno = false;
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.lleno) throw new Error("QuotaExceededError"); this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
type Modo = "bien" | "sinRed" | "seCorta" | "sinSesion";
/** `seCorta`: el servidor guarda, pero la respuesta no llega. */
const conexion = () => { const c = { modo: "bien" as Modo, envios: 0 }; return c; };
const servidor = (c: ReturnType<typeof conexion>, yo = YO): Servidor => ({
  async leer() { if (c.modo !== "bien") return { ok: false, status: c.modo === "sinSesion" ? 401 : 0, mensaje: "" }; const t = await verTabla(fuente, yo, 1, DURANTE); return t ? { ok: true, datos: t } : { ok: false, status: 404, mensaje: "" }; },
  async enviar(a: AccionJurado) {
    if (c.modo === "sinRed" || c.modo === "sinSesion") return { ok: false, status: c.modo === "sinSesion" ? 401 : 0, mensaje: "" };
    c.envios++;
    const r = await hacerJurado(fuente, { id: yo, nombre: "Jurado" }, 1, a, DURANTE);
    if (c.modo === "seCorta") return { ok: false, status: 0, mensaje: "" };
    return r.ok ? { ok: true, datos: { ops: r.ops } } : { ok: false, status: 409, mensaje: r.mensaje };
  },
});
let serie = 0;
const abrir = async (a: Almacen | null, c = conexion(), yo = YO) => new Mesa(yo, (await verTabla(fuente, yo, 1, DURANTE))!, a, servidor(c, yo), () => DURANTE, () => `prueba-${++serie}`);
const nota = async (n: number) => (await leerNotas({ persona: id(n) })).find((x) => x.puesto === "cap");

describe("La tabla sin conexión", () => {
  it("lo que se escribe sin internet queda en el equipo, sobrevive a cerrar la ventana y se envía solo al volver", async () => {
    await conJornada();
    const a = new Memoria(), c = conexion(), m = await abrir(a, c);
    c.modo = "sinRed";
    for (let i = 0; i < 44; i++) for (const k of ["p1", "p2", "p3"] as const) m.poner(id(i), k, 1 + (i % 5));
    m.poner(id(0), "com", "Muy"); m.poner(id(0), "com", "Muy buena"); m.poner(id(0), "dis", "Sábados - Tarde");
    expect(await m.girar()).toBe(false);
    expect(m.ver()).toMatchObject({ red: "red", pendientes: 134 });
    expect(a.length).toBe(134);
    expect(await leerNotas({})).toHaveLength(0);
    // Otra ventana, más tarde, en el mismo equipo.
    c.modo = "bien";
    const otra = await abrir(a, c);
    expect(otra.ver().notas[id(7)]).toMatchObject({ p1: 3, p2: 3, p3: 3 });
    expect(await otra.girar()).toBe(true);
    expect(otra.ver()).toMatchObject({ red: "ok", pendientes: 0, avisos: [] });
    expect(a.length).toBe(0);
    expect(c.envios).toBe(6);
    for (let i = 0; i < 44; i++) expect(await nota(i)).toMatchObject({ p1: 1 + (i % 5), p2: 1 + (i % 5), p3: 1 + (i % 5) });
    expect(await nota(0)).toMatchObject({ com: "Muy buena", dis: "Sábados - Tarde" });
  });
  it("si la respuesta se pierde después de guardar, el segundo envío no duplica ni daña nada", async () => {
    await conJornada(4);
    const a = new Memoria(), c = conexion(), m = await abrir(a, c);
    c.modo = "seCorta";
    m.poner(id(0), "p1", 3);
    await m.girar();
    expect(m.ver().pendientes).toBe(1);
    // Mientras tanto corrige la misma nota: parte de la que ya pudo llegar.
    m.poner(id(0), "p1", 5);
    c.modo = "bien";
    await m.girar();
    expect(await nota(0)).toMatchObject({ p1: 5, pendientes: [] });
    expect(m.ver()).toMatchObject({ pendientes: 0, red: "ok" });
    expect((await (await getDb()).collection("ent_notas").findOne({ persona: id(0) }))!.cambios).toHaveLength(2);
  });
  it("dos pestañas abiertas con cambios en el mismo equipo: llegan los dos y la misma casilla no se pisa", async () => {
    await conJornada(4);
    const a = new Memoria(), c = conexion(), uno = await abrir(a, c), dos = await abrir(a, c);
    c.modo = "sinRed";
    uno.poner(id(0), "p1", 3); dos.poner(id(1), "p1", 4); dos.poner(id(0), "p1", 5);
    c.modo = "bien";
    await Promise.all([uno.girar(), dos.girar()]);
    await uno.girar(); await dos.girar();
    expect(a.length).toBe(0);
    expect((await nota(1))!.p1).toBe(4);
    const n = (await nota(0))!;
    expect([3, 5]).toContain(n.p1);
    expect(n.pendientes.map((x) => x.a)).toEqual([n.p1 === 3 ? 5 : 3]);
    expect(uno.ver().tabla.choques).toHaveLength(1);
    expect(dos.ver().tabla.choques).toHaveLength(1);
  });
  it("escribir mientras se envía no pierde nada", async () => {
    await conJornada(44);
    const c = conexion(), m = await abrir(new Memoria(), c), vueltas: Promise<boolean>[] = [];
    for (let i = 0; i < 44; i++) { m.poner(id(i), "p1", 4); vueltas.push(m.girar()); await new Promise((r) => setTimeout(r, i % 3)); m.poner(id(i), "p1", 2); }
    await Promise.all(vueltas); await m.girar();
    expect(m.ver().pendientes).toBe(0);
    for (let i = 0; i < 44; i++) expect(await nota(i)).toMatchObject({ p1: 2, pendientes: [] });
  });
  it("con la sesión vencida, o sin espacio en el equipo, las notas siguen en pantalla y se avisa", async () => {
    await conJornada(4);
    const a = new Memoria(), c = conexion(), m = await abrir(a, c);
    c.modo = "sinSesion"; m.poner(id(0), "p1", 3); await m.girar();
    expect(m.ver()).toMatchObject({ red: "sesion", pendientes: 1 });
    a.lleno = true; m.poner(id(0), "p2", 4);
    expect(m.ver()).toMatchObject({ sinAlmacen: true, pendientes: 2 });
    c.modo = "bien"; await m.girar();
    expect(await nota(0)).toMatchObject({ p1: 3, p2: 4 });
  });
  it("un cambio dañado no detiene a los demás", async () => {
    await conJornada(4);
    const a = new Memoria(), m0 = await abrir(a), bueno = servidor(conexion());
    m0.poner(id(0), "p1", 3); m0.poner(id(1), "p1", 4); a.setItem(`jc_ent_${YO}_1_x`, "{no es json");
    const estricto: Servidor = { leer: bueno.leer, enviar: async (x) => (x.accion === "notas" && x.ops.some((o) => o.persona === id(0)) ? { ok: false, status: 400, mensaje: "Ese valor no es de esa casilla." } : bueno.enviar(x)) };
    const m = new Mesa(YO, (await verTabla(fuente, YO, 1, DURANTE))!, a, estricto, () => DURANTE);
    await m.girar();
    expect((await nota(1))!.p1).toBe(4);
    expect(m.ver().avisos).toHaveLength(1);
  });
  it("lo que quedó de otra jornada se envía desde la lista, y nunca lo de otra persona", async () => {
    await conJornada();
    const a = new Memoria(), c = conexion();
    (await abrir(a, c)).poner(id(0), "p1", 3);
    (await abrir(a, c, jid(1))).poner(id(0), "p1", 5);
    const s = servidor(c);
    expect(await enviarSobrantes(YO, a, async (n, x) => { expect(n).toBe(1); return s.enviar(x); })).toEqual({ enviados: 1, quedan: 0 });
    expect(a.length).toBe(1);
    expect((await nota(0))!.p1).toBe(3);
  });
});

describe("Las hojas de papel", () => {
  const letras = (s: string) => Buffer.from(s, "hex").toString("latin1");
  it("una página por puesto, y todo queda dentro de la carta aunque el panel esté lleno o los nombres sean largos", async () => {
    const j = await conJornada();
    for (const p of mundo.gente) { p.nombres = "María de los Ángeles Guadalupe"; p.apellidos = "Fernández de Córdoba Ñáñez"; p.correo = "un.correo.larguisimo.de.prueba.para.la.hoja@prueba.test"; }
    const de = new Map(mundo.gente.map((p) => [p.id, p])), hojas = hojasDe(j, { que: "jor", panel: 0, puesto: "cap" }).map(({ p, puesto }) => armarHoja(j, p, puesto, configInicial(FASE), de, () => "Jurado de prueba con un nombre bastante largo", "24 de febrero, 4:00 p. m."));
    const pdf = Buffer.from(pdfDeHojas(hojas, "Hojas")), texto = pdf.toString("latin1");
    expect(hojas).toHaveLength(8);
    expect(texto.match(/\/Type \/Page /g)).toHaveLength(8);
    expect(texto).toContain("/Count 8");
    const paginas = [...texto.matchAll(/\/Length (\d+) \/FlateDecode >>|\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g)].map((m) => inflateSync(pdf.subarray(m.index + m[0].length, m.index + m[0].length + Number(m[2]))).toString("latin1"));
    expect(paginas).toHaveLength(8);
    const alto = (PAGINA.alto * 72) / 25.4, ancho = (PAGINA.ancho * 72) / 25.4;
    for (const [i, p] of paginas.entries()) {
      for (const m of p.matchAll(/([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) re/g)) { const [x, y, w, h] = m.slice(1).map(Number) as [number, number, number, number]; expect(x).toBeGreaterThan(0); expect(y).toBeGreaterThan(0); expect(x + w).toBeLessThan(ancho); expect(y + h).toBeLessThan(alto); }
      for (const m of p.matchAll(/\/F(\d) ([\d.]+) Tf .*? rg ([\d.-]+) ([\d.-]+) Td <([0-9a-f]*)>/g)) { const t = letras(m[5]!).replace(/\x85/g, "…"), x = Number(m[3]); expect(Number(m[4])).toBeGreaterThan(15); expect(x + (anchoTexto(t, { tam: Number(m[2]), negrita: m[1] === "2" }) * 72) / 25.4).toBeLessThan(ancho - 15); }
      const t = [...p.matchAll(/<([0-9a-f]*)> Tj/g)].map((m) => letras(m[1]!));
      expect(t.filter((x) => x.startsWith("G1-P")).length).toBe(44);
      expect(t.some((x) => x.includes("un.correo"))).toBe(hojas[i]!.puesto === "sop");
      // Celular, cita y correo nunca salen cortados.
      expect(t.filter((x) => /^\+57 300 000 \d{4}$/.test(x)).length).toBe(hojas[i]!.puesto === "sop" ? 44 : 0);
      expect(t.filter((x) => /^\d+:\d\d\sa\.\sm\.$|^12:\d\d\sp\.\sm\.$/.test(x)).length).toBe(44);
      expect(t.filter((x) => x === "María de los Ángeles Guadalupe" || x === "Fernández de Córdoba Ñáñez").length).toBe(88);
      expect(t.filter((x) => x.endsWith("@prueba.test")).length).toBe(hojas[i]!.puesto === "sop" ? 44 : 0);
    }
  });
  it("las columnas llenan el ancho y las filas caben desde una persona hasta 84", () => {
    for (const p of PUESTOS) expect(columnasDe(p).reduce((n, c) => n + c.ancho, 0)).toBeCloseTo(UTIL, 5);
    for (const n of [1, 20, 44, 84]) { expect(altoFila(n) * n + PAGINA.cabeza + PAGINA.titulos + PAGINA.pie).toBeLessThanOrEqual(PAGINA.alto - 2 * PAGINA.margen + 0.001); expect(letraFila(n) * 0.3528).toBeLessThan(altoFila(n)); }
    expect(letraFila(44)).toBeGreaterThan(7);
  });
  it("recorta sin partir letras y conserva tildes y eñes", () => {
    expect(recortar("Ñandú", 100, { tam: 9 })).toBe("Ñandú");
    expect(recortar("Fernández de Córdoba", 20, { tam: 9 })).toMatch(/^Fern.*…$/);
    expect(anchoTexto("Hola", { tam: 10 })).toBeCloseTo(((722 + 556 + 222 + 556) / 1000) * 10 / 2.8346, 2);
  });
});
