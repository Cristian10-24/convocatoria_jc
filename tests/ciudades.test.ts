// «Ciudades» del panel: sin nada guardado todo sigue como en el código; una ciudad nueva llega al formulario; la que se quita deja de
// ofrecerse, pero nadie pierde la suya; y las reglas y los permisos de cada cambio.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sedesDeLanding } from "@/app/_datos/ciudades";
import { inscripciones } from "@/app/_datos/personas";
import { POST as ruta } from "@/app/api/admin/ciudades/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import Landing from "@/modules/convocatoria/components/Landing";
import { COL_CIUDADES, leerCiudades } from "@/modules/inscripcion/ciudades/almacen";
import { aplicarCambio, conCiudades, sedesDelCodigo, type AccionCiudad, type Catalogo } from "@/modules/inscripcion/ciudades/modelo";
import { cambiarCiudades, vistaCiudades } from "@/modules/inscripcion/ciudades/service";
import { COL_BORRADORES } from "@/modules/inscripcion/borradores/repository";
import { DEFINICIONES } from "@/modules/inscripcion/config/paises";
import { definicionDePagina } from "@/modules/inscripcion/formulario/almacen";
import { leerFormularios } from "@/modules/inscripcion/formulario/leer";
import { nombreSede } from "@/modules/inscripcion/panel/presentacion";
import { COLECCION, type Inscripcion } from "@/modules/inscripcion/repository";
import { ciudadesDelPais, ciudadesParaElegir } from "@/modules/inscripcion/schema";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { cedulaUy } from "./inscripcion-datos";
import { nuevaCol, nuevaUy } from "./inscripcion-paises-datos";

const env = process.env as Record<string, string | undefined>;
const ANA = { id: "a".repeat(24), nombre: "Ana" }, CLAVE = "Temporal-de-prueba-1";
const INICIAL: Catalogo = { sedes: PAISES.flatMap((p) => sedesDelCodigo(DEFINICIONES[p])), anteriores: [] };
const guardarla = (x: Partial<Extract<AccionCiudad, { accion: "guardar" }>> = {}): AccionCiudad => ({ accion: "guardar", id: null, pais: "col", nombre: "Bucaramanga", cercanas: "Floridablanca, Girón", activa: true, ...x });
const aplica = (a: AccionCiudad, c = INICIAL, enUso = false) => aplicarCambio(c, a, () => enUso);
const bien = (a: AccionCiudad, c = INICIAL) => { const r = aplica(a, c); if (!r.ok) throw new Error(`${r.mensaje} ${JSON.stringify(r.errores)}`); return r; };
const mal = (a: AccionCiudad, c = INICIAL, enUso = false) => { const r = aplica(a, c, enUso); if (r.ok) throw new Error("debía fallar"); return r; };
const ciudades = (p: PaisSlug, c: Catalogo | null) => ciudadesDelPais(conCiudades(DEFINICIONES[p], c));

describe("reglas", () => {
  it("sin nada guardado es la misma definición, y guardar sin cambiar nada ofrece lo mismo", () => {
    for (const p of PAISES) {
      expect(conCiudades(DEFINICIONES[p], null)).toBe(DEFINICIONES[p]);
      expect(ciudades(p, INICIAL)).toEqual(ciudadesDelPais(DEFINICIONES[p]));
    }
  });
  it("editar cualquier ciudad y dejarla como estaba no cambia nada", async () => {
    for (const s of INICIAL.sedes) {
      const cercanas = (s.ciudad === s.nombre ? s.cercanas : [s.ciudad, ...s.cercanas]).join(", ");
      expect(bien({ accion: "guardar", id: s.id, pais: s.pais, nombre: s.nombre, cercanas, activa: true }), s.nombre).toMatchObject({ cambio: "" });
    }
  });
  it("agrega una ciudad solo en su país, con sus cercanas y un id propio", () => {
    const r = bien(guardarla());
    expect(r.catalogo.sedes.at(-1)).toMatchObject({ id: "bucaramanga", pais: "col", cercanas: ["Floridablanca", "Girón"] });
    expect(ciudades("col", r.catalogo).filter((c) => c.sede === "bucaramanga").map((c) => c.ciudad).sort()).toEqual(["Bucaramanga", "Floridablanca", "Girón"]);
    expect(ciudades("uy", r.catalogo)).toEqual(ciudadesDelPais(DEFINICIONES.uy));
    expect(bien(guardarla({ nombre: "Otra" })).catalogo.sedes.at(-1)!.id).not.toBe("otra");
  });
  it("no repite ciudades ni acepta nombres raros", () => {
    expect(mal(guardarla({ nombre: "bogota d.c." })).errores.nombre).toMatch(/ya está en Colombia/);
    expect(mal(guardarla({ nombre: "Soacha" })).errores.nombre).toMatch(/Bogotá D\.C\. ya la tiene/);
    expect(mal(guardarla({ cercanas: "Girón, soacha" })).errores.cercanas).toMatch(/Bogotá D\.C\. ya tiene Soacha/);
    for (const nombre of ["", "  ", "<b>x</b>", "1", "=HYPERLINK(1)"]) expect(mal(guardarla({ nombre })).errores, nombre).toHaveProperty("nombre");
    expect(mal(guardarla({ cercanas: "Girón, <script>" })).errores).toHaveProperty("cercanas");
  });
  it("no deja un país sin ciudades ni elimina una que tiene personas", () => {
    expect(mal({ accion: "estado", id: "panama", activa: false }).mensaje).toMatch(/única ciudad activa/);
    expect(mal({ accion: "eliminar", id: "panama" }).mensaje).toMatch(/única ciudad activa/);
    expect(mal({ accion: "eliminar", id: "cali" }, INICIAL, true).mensaje).toMatch(/Solo puedes desactivarla/);
    expect(bien({ accion: "eliminar", id: "cali" }).catalogo.sedes.some((s) => s.id === "cali")).toBe(false);
  });
  it("lo que se deja de ofrecer sigue valiendo para quien lo eligió, y solo para esa persona se ve", () => {
    const c = bien({ accion: "estado", id: "cali", activa: false }).catalogo, def = conCiudades(DEFINICIONES.col, c);
    const lista = (elegida: string) => ciudadesParaElegir(def, elegida).map((x) => x.ciudad);
    expect(lista("")).not.toContain("Cali");
    expect(lista("Jamundí")).toContain("Jamundí");
    expect(lista("Jamundí")).not.toContain("Cali");
    expect(ciudades("col", bien({ accion: "estado", id: "cali", activa: true }, c).catalogo)).toEqual(ciudadesDelPais(DEFINICIONES.col));
  });
});

describe("en la base", () => {
  let mongo: MongoMemoryServer, n = 0;
  const cab = (cookie?: string, origin = "http://localhost") => ({ host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.72.0.${n++ % 250}`, ...(cookie ? { cookie } : {}) });
  const cambiar = async (cambio: AccionCiudad) => cambiarCiudades({ version: (await vistaCiudades()).version, cambio }, ANA);
  const enviar = async (pais: PaisSlug, datos: Record<string, unknown>) => (await inscribir(new Request("http://localhost/api/inscripciones", { method: "POST", headers: cab(), body: JSON.stringify({ pais, datos, sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia: randomUUID(), origen: {} }) }))).status;
  const docs = async () => (await getDb()).collection<Inscripcion>(COLECCION).find().sort({ _id: 1 }).toArray();
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "ciudades", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48), CONVOCATORIA_CONFIG: JSON.stringify({ uy: { estado: "abierta" }, col: { estado: "abierta" } }), RATE_LIMIT_INSCRIPCION: "60" });
    delete env.TURNSTILE_SECRET_KEY;
    reiniciarEntorno();
  }, 120_000);
  beforeEach(async () => { const db = await getDb(); await Promise.all([COL_CIUDADES, COLECCION, COL_BORRADORES].map((c) => db.collection(c).deleteMany({}))); });
  afterAll(async () => { await cerrarDb(); await mongo.stop(); });

  it("la pantalla empieza con las ciudades del código, y mirarla no guarda nada", async () => {
    const v = await vistaCiudades();
    expect([v.version, v.filas.length, v.filas.every((f) => f.activa && !f.enUso)]).toEqual([0, INICIAL.sedes.length, true]);
    expect(await leerCiudades()).toBeNull();
    for (const p of PAISES) expect(await definicionDePagina(p)).toBe(DEFINICIONES[p]);
  });

  it("en una ciudad nueva se puede inscribir alguien, y el panel, los criterios y la landing la conocen", async () => {
    expect(await enviar("col", nuevaCol({ ciudad: "Girón" }))).toBe(400);
    expect(await cambiar(guardarla())).toMatchObject({ ok: true });
    expect(await enviar("col", nuevaCol({ ciudad: "Girón" }))).toBe(201);
    expect((await docs())[0]).toMatchObject({ sede: "bucaramanga", ciudad: "Girón" });
    expect(nombreSede("col", "bucaramanga", await leerFormularios())).toBe("Bucaramanga");
    expect(await inscripciones.lugares()).toContainEqual({ id: "col|bucaramanga", pais: "col", nombre: "Bucaramanga" });
    expect((await vistaCiudades()).filas.find((f) => f.id === "bucaramanga")).toMatchObject({ inscritos: 1, enUso: true });
    expect(await cambiar({ accion: "eliminar", id: "bucaramanga" })).toMatchObject({ ok: false });
    const sedes = await sedesDeLanding("col");
    expect(renderToStaticMarkup(Landing({ pais: "col", sedes }))).toContain("Medellín (incluido el Valle de Aburrá), Bucaramanga o ciudades cercanas.");
    expect(await sedesDeLanding("ecu")).toBeNull();
  });

  it("al desactivar una ciudad, quien ya la tenía la conserva y quien la había elegido puede terminar", async () => {
    const ciudad = "Paysandú";
    expect(await enviar("uy", nuevaUy({ ciudad }))).toBe(201);
    const antes = (await docs())[0]!;
    expect(await cambiar({ accion: "estado", id: antes.sede, activa: false })).toMatchObject({ ok: true });
    expect((await docs())[0]).toEqual(antes);
    expect(nombreSede("uy", antes.sede, await leerFormularios())).toBe("Paysandú");
    expect((await inscripciones.lugares()).map((l) => l.id)).toContain(`uy|${antes.sede}`);
    expect(ciudadesDelPais((await definicionDePagina("uy"))!).map((c) => c.ciudad)).not.toContain(ciudad);
    expect(await enviar("uy", nuevaUy({ ciudad, documento: cedulaUy(4_765_432), correo: "otra.persona@ejemplo.org" }))).toBe(201);
    expect((await docs())[1]!.sede).toBe(antes.sede);
  });

  it("un formulario a medias también impide eliminar la ciudad", async () => {
    await (await getDb()).collection(COL_BORRADORES).insertOne({ convocatoria: "jc-2027", pais: "col", sede: "cali" });
    expect((await vistaCiudades()).filas.find((f) => f.id === "cali")).toMatchObject({ inscritos: 0, enUso: true });
    expect(await cambiar({ accion: "eliminar", id: "cali" })).toMatchObject({ ok: false, mensaje: expect.stringMatching(/desactivarla/) });
  });

  it("dos personas a la vez no se pisan", async () => {
    const r = await Promise.all(["Pasto", "Pereira"].map((nombre) => cambiarCiudades({ version: 0, cambio: guardarla({ nombre, cercanas: "" }) }, ANA)));
    expect(r.map((x) => x.ok).sort()).toEqual([false, true]);
    expect((await leerCiudades())!.sedes).toHaveLength(INICIAL.sedes.length + 1);
  });

  it("solo Administración las cambia; los demás quedan en la auditoría", async () => {
    const sesion = async (rol: "admin" | "coordinador" | "lector") => {
      const correo = `ciu.${rol}@tocaunavida.org`;
      await crearUsuario({ usuario: `ciu.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
      const res = await login(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify({ usuario: correo, clave: CLAVE }), headers: cab() }));
      return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
    };
    const pedir = async (cuerpo: object, cookie?: string, origin?: string) => (await ruta(new Request("http://localhost/api/admin/ciudades", { method: "POST", body: JSON.stringify(cuerpo), headers: cab(cookie, origin) }))).status;
    const [admin, coordinador, consulta] = [await sesion("admin"), await sesion("coordinador"), await sesion("lector")], cuerpo = { version: 0, cambio: guardarla() };
    expect([await pedir(cuerpo), await pedir(cuerpo, admin, "https://otro.org"), await pedir(cuerpo, coordinador), await pedir(cuerpo, consulta)]).toEqual([401, 403, 403, 403]);
    expect([await pedir(cuerpo, admin), await pedir(cuerpo, admin), await pedir({ version: 1, cambio: guardarla() }, admin), await pedir({ version: 1, cambio: { accion: "borrar_todo" } }, admin)]).toEqual([200, 409, 400, 400]);
    const acciones = (await (await getDb()).collection(COL_AUDITORIA).find({ accion: /^ciudades_/ }).toArray()).map((a) => a.accion);
    expect(acciones).toEqual(["ciudades_denegado", "ciudades_denegado", "ciudades_cambiadas"]);
  });
});
