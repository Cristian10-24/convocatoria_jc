// «Formulario» del panel: sin nada publicado el formulario público es el del código; el borrador no lo toca; publicar no estropea lo
// que ya se recibió ni a quien lo tenía abierto; y las reglas de qué se puede cambiar.
import { randomUUID } from "node:crypto";
import { Db } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as cambiar } from "@/app/api/admin/formulario/route";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario } from "@/modules/auth/service";
import { DEFINICIONES } from "@/modules/inscripcion/config/paises";
import { COL_FORMULARIO, definicionDePagina, leerFormulario } from "@/modules/inscripcion/formulario/almacen";
import { aplicarAjustes } from "@/modules/inscripcion/formulario/aplicar";
import { aplicarAccion, ORIGINALES, porQueNoPublicar, preguntasCon } from "@/modules/inscripcion/formulario/base";
import { diferencias } from "@/modules/inscripcion/formulario/diferencias";
import { leerFormularios } from "@/modules/inscripcion/formulario/leer";
import { opcionesEn, porQueNoEliminar, SIN_AJUSTES, sinCambios, type AccionBorrador, type AccionFormulario, type Ajustes, type Campos, type Pregunta, type Uso } from "@/modules/inscripcion/formulario/modelo";
import { cambiarFormulario, vistaFormulario } from "@/modules/inscripcion/formulario/service";
import { opcionesDe } from "@/modules/inscripcion/opciones";
import { columnasExportacion, seccionesDetalle } from "@/modules/inscripcion/panel/presentacion";
import { preguntasDeCriterios } from "@/modules/inscripcion/panel/paraSeleccion";
import { COLECCION, type Inscripcion } from "@/modules/inscripcion/repository";
import { Entrada, pasosVisibles, revisar as revisarEn } from "@/modules/inscripcion/schema";
import type { DefinicionPais } from "@/modules/inscripcion/config/tipos";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { hoyIso } from "@/shared/validation/fechas";
import { ACUDIENTE, cedulaUy, haceAnios } from "./inscripcion-datos";
import { nuevaCol, nuevaEcu, nuevaPan, nuevaUy } from "./inscripcion-paises-datos";

const env = process.env as Record<string, string | undefined>;
const ANA = { id: "a".repeat(24), nombre: "Ana" }, CLAVE = "Temporal-de-prueba-1";
const DATOS: Record<PaisSlug, (x?: Record<string, unknown>) => Record<string, unknown>> = { col: nuevaCol, ecu: nuevaEcu, pan: nuevaPan, uy: nuevaUy };
const HOY = hoyIso();
const revisar = (d: DefinicionPais, x: Record<string, unknown>) => { const r = revisarEn(d, Entrada.parse(x), HOY); return { ...r, ok: Boolean(r.datos) && !Object.keys(r.errores).length }; };
const NADIE: Uso = { respuestas: {}, criterios: {} };
const de = (a: Ajustes, id: string) => preguntasCon(a).find((q) => q.id === id)!;
const campos = (q: Pregunta, x: Partial<Campos> = {}): Campos => ({ texto: q.texto, vos: q.vos, ayuda: q.ayuda, ayudaVos: q.ayudaVos, paso: q.paso, tipo: q.tipo, opciones: q.opciones, limites: q.limites, paises: q.paises, si: q.si, obligatoria: q.obligatoria, ...x });
const NUEVA: Campos = { texto: "¿Tienes celular propio?", vos: "¿Tenés celular propio?", ayuda: "", ayudaVos: "", paso: "estudios", tipo: "una", opciones: [{ id: "", texto: "Sí" }, { id: "", texto: "No" }], limites: null, paises: ["col", "uy"], si: null, obligatoria: true };
const intenta = (a: Ajustes, x: AccionBorrador, uso = NADIE, publicada = SIN_AJUSTES, siguiente = 1) => aplicarAccion(a, x, uso, publicada, siguiente);
const hecho = (a: Ajustes, x: AccionBorrador, uso = NADIE, publicada = SIN_AJUSTES, siguiente = 1) => { const r = intenta(a, x, uso, publicada, siguiente); if (!r.ok) throw new Error(`${r.mensaje} ${JSON.stringify(r.errores)}`); return r; };
const falla = (a: Ajustes, x: AccionBorrador, uso = NADIE) => { const r = intenta(a, x, uso); if (r.ok) throw new Error("debía fallar"); return r; };
const edita = (a: Ajustes, id: string, x: Partial<Campos>): AccionBorrador => ({ accion: "editar", id, pregunta: campos(de(a, id), x) });
const con = (pais: PaisSlug, a: Ajustes, n = 1) => aplicarAjustes(DEFINICIONES[pais], a, n);

describe("sin nada publicado", () => {
  it("cada país recibe exactamente la definición del código", () => {
    for (const p of PAISES) expect(aplicarAjustes(DEFINICIONES[p], SIN_AJUSTES, 0)).toBe(DEFINICIONES[p]);
  });

  it("publicar sin cambios de fondo da las mismas preguntas, el mismo orden y la misma validación", () => {
    for (const p of PAISES) {
      const d = con(p, SIN_AJUSTES);
      expect(d.pasos.map((x) => x.campos)).toEqual(DEFINICIONES[p].pasos.map((x) => x.campos));
      const menor = { fechaNacimiento: haceAnios(16), ...ACUDIENTE };
      for (const datos of [DATOS[p](), DATOS[p]({ ...menor }), DATOS[p]({ promedio: "99" }), DATOS[p]({ genero: "" }), DATOS[p]({ institucion: undefined, talla: "zz" }), {}]) {
        expect(revisar(d, datos)).toEqual(revisar(DEFINICIONES[p], datos));
        expect(pasosVisibles(d, datos as never, HOY)).toEqual(pasosVisibles(DEFINICIONES[p], datos as never, HOY));
      }
    }
  });

  it("editar una pregunta y dejarla como estaba no cuenta como cambio", () => {
    const uno = hecho(SIN_AJUSTES, edita(SIN_AJUSTES, "institucion", { texto: "¿Dónde estudias?" })).ajustes;
    expect(Object.keys(uno.cambios)).toEqual(["institucion"]);
    expect(hecho(uno, { accion: "editar", id: "institucion", pregunta: campos(de(SIN_AJUSTES, "institucion")) }).ajustes).toEqual(SIN_AJUSTES);
    const movida = hecho(SIN_AJUSTES, { accion: "mover", id: "institucion", puesto: 0 }).ajustes;
    const era = ORIGINALES.filter((q) => q.paso === "estudios").findIndex((q) => q.id === "institucion");
    expect(sinCambios(hecho(movida, { accion: "mover", id: "institucion", puesto: era }).ajustes)).toBe(true);
  });
});

describe("qué se puede cambiar", () => {
  it("agrega una pregunta con ids propios, solo en sus países, y la valida", () => {
    const r = hecho(SIN_AJUSTES, { accion: "agregar", pregunta: NUEVA });
    expect(r.ajustes.nuevas[0]).toMatchObject({ id: "n1", opciones: [{ id: "o2", texto: "Sí" }, { id: "o3", texto: "No" }] });
    expect(r.siguiente).toBe(4);
    const uy = con("uy", r.ajustes), sin = revisar(uy, nuevaUy());
    expect(sin.ok).toBe(false);
    expect(revisar(uy, nuevaUy({ extra: { n1: "o9" } })).ok).toBe(false);
    const bien = revisar(uy, nuevaUy({ extra: { n1: "o2" } }));
    expect(bien.datos?.extra).toEqual({ n1: "o2" });
    expect(con("ecu", r.ajustes).pasos.flatMap((p) => p.campos)).not.toContain("n1");
    // En un país que no la hace, no se guarda aunque llegue.
    const ecu = revisar(con("ecu", r.ajustes), nuevaEcu({ extra: { n1: "o2" } }));
    expect(ecu.datos?.extra).toBeFalsy();
  });

  it("revisa lo que falta en una pregunta nueva", () => {
    const e = (x: Partial<Campos>) => falla(SIN_AJUSTES, { accion: "agregar", pregunta: { ...NUEVA, ...x } }).errores;
    expect(e({ texto: "" })).toHaveProperty("texto");
    expect(e({ paises: [] })).toHaveProperty("paises");
    expect(e({ opciones: [{ id: "", texto: "Sí" }] })).toHaveProperty("opciones");
    expect(e({ opciones: [{ id: "", texto: "Sí" }, { id: "", texto: "sí" }] })).toHaveProperty("opciones");
    expect(e({ paso: "ubicacion" })).toHaveProperty("paso");
    expect(e({ si: { campo: "nohay", opcion: "x" } })).toHaveProperty("si");
    expect(e({ tipo: "numero", limites: { col: { min: 5, max: 1 }, uy: { min: 0, max: 1 } } })).toHaveProperty("limites");
  });

  it("de una pregunta que el sistema necesita solo cambian el texto y la ayuda", () => {
    const r = hecho(SIN_AJUSTES, edita(SIN_AJUSTES, "correo", { texto: "Tu correo", obligatoria: false, paises: ["uy"], paso: "cierre" }));
    expect(de(r.ajustes, "correo")).toMatchObject({ texto: "Tu correo", obligatoria: true, paises: ["col", "ecu", "pan", "uy"], paso: de(SIN_AJUSTES, "correo").paso });
    for (const accion of [{ accion: "mostrar", id: "correo", visible: false }, { accion: "eliminar", id: "documento" }, { accion: "mover", id: "ciudad", puesto: 1 }, edita(SIN_AJUSTES, "ciudad", { texto: "Otra" })] as AccionBorrador[]) expect(falla(SIN_AJUSTES, accion).mensaje).toBeTruthy();
    expect(falla(SIN_AJUSTES, edita(SIN_AJUSTES, "genero", { paso: "perfil" })).errores).toHaveProperty("paso");
    expect(falla(SIN_AJUSTES, edita(SIN_AJUSTES, "genero", { tipo: "texto" })).errores).toHaveProperty("tipo");
  });

  it("no deja ocultar lo que usa un criterio, ni eliminar lo que ya tiene respuestas", () => {
    const uso: Uso = { respuestas: { talla: { uy: 60 } }, criterios: { horas: ["Tiempo disponible"] } };
    expect(falla(SIN_AJUSTES, { accion: "mostrar", id: "horas", visible: false }, uso)).toMatchObject({ titulo: "Primero cambia el criterio" });
    expect(falla(SIN_AJUSTES, { accion: "eliminar", id: "horas" }, uso).mensaje).toContain("Tiempo disponible");
    expect(falla(SIN_AJUSTES, { accion: "eliminar", id: "talla" }, uso).mensaje).toContain("60 personas ya la respondieron");
    expect(porQueNoEliminar(de(SIN_AJUSTES, "talla"), uso)?.ocultable).toBe(true);
    // Si la respuesta o el criterio llegan después de armar el borrador, tampoco se publica.
    const sin = hecho(SIN_AJUSTES, { accion: "eliminar", id: "talla" }).ajustes, oculta = hecho(SIN_AJUSTES, { accion: "mostrar", id: "horas", visible: false }).ajustes;
    expect([porQueNoPublicar(SIN_AJUSTES, sin, NADIE), porQueNoPublicar(SIN_AJUSTES, oculta, NADIE)]).toEqual([null, null]);
    expect(porQueNoPublicar(SIN_AJUSTES, sin, uso)).toContain("ya tiene respuestas");
    expect(porQueNoPublicar(SIN_AJUSTES, oculta, uso)).toContain("Tiempo disponible");
  });

  it("ocultar se lleva las que dependen de ella; ni se piden ni se guardan", () => {
    const a = hecho(SIN_AJUSTES, { accion: "mostrar", id: "canal", visible: false }).ajustes;
    expect([de(a, "canal").oculta, de(a, "embajador").oculta, de(a, "canalOtro").oculta]).toEqual([true, true, true]);
    const r = revisar(con("col", a), nuevaCol());
    expect(r.ok).toBe(true);
    expect([r.datos?.canal, r.datos?.embajador]).toEqual(["", undefined]);
  });

  it("cambia si es obligatoria, a quién se muestra y según qué respuesta", () => {
    const opcional = hecho(SIN_AJUSTES, edita(SIN_AJUSTES, "institucion", { obligatoria: false })).ajustes;
    expect(revisar(DEFINICIONES.uy, nuevaUy({ institucion: "" })).ok).toBe(false);
    expect(revisar(con("uy", opcional), nuevaUy({ institucion: "" })).ok).toBe(true);
    const menores = hecho(SIN_AJUSTES, { accion: "agregar", pregunta: { ...NUEVA, si: "menor" } }).ajustes;
    expect(revisar(con("uy", menores), nuevaUy()).ok).toBe(true);
    const nino = { fechaNacimiento: haceAnios(16), ...ACUDIENTE };
    expect(revisar(con("uy", menores), nuevaUy(nino)).ok).toBe(false);
    const segun = hecho(SIN_AJUSTES, { accion: "agregar", pregunta: { ...NUEVA, tipo: "texto", opciones: [], si: { campo: "computadora", opcion: "propia" } } }).ajustes;
    expect(revisar(con("uy", segun), nuevaUy()).ok).toBe(false);
    expect(revisar(con("uy", segun), nuevaUy({ computadora: opcionesEn(de(segun, "computadora"), "uy").find((o) => o.id !== "propia")!.id })).ok).toBe(true);
  });

  it("los números respetan los valores de cada país", () => {
    const a = hecho(SIN_AJUSTES, { accion: "agregar", pregunta: { ...NUEVA, tipo: "numero", opciones: [], limites: { col: { min: 0, max: 5 }, uy: { min: 1, max: 12 } } } }).ajustes;
    const da = (n: string) => revisar(con("uy", a), nuevaUy({ extra: { n1: n } }));
    expect([da("12").ok, da("13").ok, da("hola").ok]).toEqual([true, false, false]);
    const r = da("7,5");
    expect(r.datos?.extra).toEqual({ n1: 7.5 });
  });

  it("la opción corregida conserva su id, y la que vuelve recupera el suyo", () => {
    const base = opcionesEn(de(SIN_AJUSTES, "horas"), "uy"), [primera, segunda] = [base[0]!, base[1]!];
    const corregida = hecho(SIN_AJUSTES, edita(SIN_AJUSTES, "horas", { opciones: [{ ...primera, texto: "Poquitas" }, ...base.slice(1)] })).ajustes;
    expect(opcionesEn(de(corregida, "horas"), "uy")[0]).toEqual({ id: primera.id, texto: "Poquitas" });
    const sin = hecho(SIN_AJUSTES, edita(SIN_AJUSTES, "horas", { opciones: base.filter((o) => o.id !== segunda.id) })).ajustes;
    const vuelve = hecho(sin, edita(sin, "horas", { opciones: [...base.filter((o) => o.id !== segunda.id), { id: "", texto: segunda.texto }, { id: "", texto: "Otra cantidad" }] })).ajustes;
    expect(opcionesEn(de(vuelve, "horas"), "uy").slice(-2)).toEqual([segunda, { id: "o1", texto: "Otra cantidad" }]);
  });

  it("dice qué cambió, con el antes y el después", () => {
    let a = hecho(SIN_AJUSTES, edita(SIN_AJUSTES, "institucion", { texto: "¿Dónde estudias?" })).ajustes;
    a = hecho(a, { accion: "agregar", pregunta: NUEVA }).ajustes;
    a = hecho(a, { accion: "mostrar", id: "talla", visible: false }).ajustes;
    a = hecho(a, { accion: "mover", id: "horas", puesto: 0 }).ajustes;
    const d = diferencias(preguntasCon(SIN_AJUSTES), preguntasCon(a), () => 60);
    expect(d.map((x) => x.tipo).sort()).toEqual(["Modificada", "Nueva", "Oculta", "Orden"]);
    expect(d.find((x) => x.tipo === "Modificada")!.filas).toEqual([{ nombre: "Pregunta", antes: de(SIN_AJUSTES, "institucion").texto, ahora: "¿Dónde estudias?" }]);
    expect(d.find((x) => x.tipo === "Oculta")!.filas[0]!.ahora).toContain("60");
  });
});

describe("guardar y publicar", () => {
  let mongo: MongoMemoryServer, ip = 0, cedula = 4_000_000;
  const criterios = async () => [{ pregunta: "horas", nombre: "Tiempo disponible" }];
  const guardar = async (cambio: AccionFormulario) => { const r = await cambiarFormulario({ version: (await leerFormulario()).version, cambio }, ANA, criterios); if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
  const cab = (cookie?: string, origin = "http://localhost") => ({ host: "localhost", origin, "content-type": "application/json", "x-real-ip": `10.65.0.${ip++ % 250}`, ...(cookie ? { cookie } : {}) });
  const enviar = async (extra: Record<string, unknown> = {}, formulario?: number) => {
    const datos = nuevaUy({ documento: cedulaUy(cedula++), correo: `persona${cedula}@gmail.com`, ...extra });
    const res = await inscribir(new Request("http://localhost/api/inscripciones", { method: "POST", headers: cab(), body: JSON.stringify({ pais: "uy", datos, sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia: randomUUID(), origen: {}, formulario }) }));
    return { status: res.status, cuerpo: (await res.json()) as { errores?: Record<string, string>; radicado?: string } };
  };
  const docs = async () => (await getDb()).collection<Inscripcion>(COLECCION).find().sort({ _id: 1 }).toArray();
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "formulario", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48), CONVOCATORIA_CONFIG: JSON.stringify({ uy: { estado: "abierta" } }), RATE_LIMIT_INSCRIPCION: "60" });
    delete env.TURNSTILE_SECRET_KEY;
    reiniciarEntorno();
  }, 120_000);
  beforeEach(async () => { const db = await getDb(); await Promise.all([COL_FORMULARIO, COLECCION].map((c) => db.collection(c).deleteMany({}))); });
  afterAll(async () => { await cerrarDb(); await mongo.stop(); });

  it("el borrador no llega al público hasta publicar, y descartar lo deja como estaba", async () => {
    await guardar({ accion: "agregar", pregunta: NUEVA });
    expect(await definicionDePagina("uy")).toBe(DEFINICIONES.uy);
    expect((await vistaFormulario(criterios)).diferencias).toHaveLength(1);
    await guardar({ accion: "descartar" });
    expect(await leerFormulario()).toMatchObject({ borrador: null, publicadas: [], version: 2, siguiente: 4 });
    await guardar({ accion: "agregar", pregunta: NUEVA });
    expect((await guardar({ accion: "publicar" })).publico).toBe(true);
    const def = (await definicionDePagina("uy"))!;
    expect(def.version).toBe(1);
    // El número siguió: el id de la descartada no se reutiliza.
    expect(def.pasos.flatMap((p) => p.campos)).toContain("n4");
    expect((await cambiarFormulario({ version: (await leerFormulario()).version, cambio: { accion: "publicar" } }, ANA, criterios))).toMatchObject({ ok: false, mensaje: "No hay cambios por publicar." });
  });

  it("quien tenía abierto el formulario anterior lo puede enviar, y cada inscripción se lee con el suyo", async () => {
    expect((await enviar()).status).toBe(201);
    await guardar({ accion: "agregar", pregunta: NUEVA });
    await guardar({ accion: "agregar", pregunta: { ...NUEVA, texto: "Dato delicado", vos: "", paso: "sociodemograficos", obligatoria: false } });
    const horas = opcionesEn(de(SIN_AJUSTES, "horas"), "uy");
    await guardar(edita(SIN_AJUSTES, "horas", { opciones: horas.filter((o) => o.id !== "10a15") }));
    await guardar({ accion: "publicar" });
    // Sin versión: la página vieja, con la opción que ya no está y sin la pregunta nueva.
    expect((await enviar()).status).toBe(201);
    const nueva = await enviar({}, 1);
    expect(nueva.status).toBe(400);
    expect(Object.keys(nueva.cuerpo.errores ?? {})).toEqual(expect.arrayContaining(["n1"]));
    expect((await enviar({ horas: horas.find((o) => o.id !== "10a15")!.id, extra: { n1: "o2", n4: "o5" } }, 1)).status).toBe(201);

    const [a, b, c] = await docs(), f = await leerFormularios();
    expect([a!.formulario, b!.formulario, c!.formulario, c!.extra]).toEqual([undefined, undefined, 1, { n1: "o2", n4: "o5" }]);
    const valor = (d: Inscripcion, titulo: string) => columnasExportacion(true, f).find((x) => x.titulo === titulo)!.valor(d);
    expect([valor(b!, NUEVA.texto), valor(c!, NUEVA.texto), valor(c!, "Dato delicado")]).toEqual(["", "Sí", "Sí"]);
    expect(columnasExportacion(false, f).map((x) => x.titulo)).not.toContain("Dato delicado");
    const filas = (ver: boolean) => seccionesDetalle(c!, ver, f).flatMap((s) => s.filas);
    expect(filas(true).find((x) => x.etiqueta === "Dato delicado")?.valor).toBe("Sí");
    expect(filas(false).find((x) => x.etiqueta === "Dato delicado")).toMatchObject({ reservado: true });
    expect(JSON.stringify(seccionesDetalle(a!, true, f))).toBe(JSON.stringify(seccionesDetalle(a!, true)));
    // La opción retirada sigue disponible para los criterios: hay personas que la eligieron.
    expect(JSON.stringify(preguntasDeCriterios(f).find((q) => q.id === "horas"))).toContain("10a15");
    expect((await vistaFormulario(criterios)).uso.respuestas.n1).toEqual({ uy: 1 });
  });

  it("la opción retirada vale para quien ya la había elegido a medias", async () => {
    const horas = opcionesEn(de(SIN_AJUSTES, "horas"), "uy");
    await guardar(edita(SIN_AJUSTES, "horas", { opciones: horas.filter((o) => o.id !== "10a15") }));
    await guardar({ accion: "publicar" });
    const def = (await definicionDePagina("uy"))!;
    expect(opcionesDe(def, "horas")!.map((o) => o.id)).not.toContain("10a15");
    expect(revisar(def, nuevaUy({ horas: "10a15" })).ok).toBe(true);
    // Sigue valiendo después de publicar otra vez.
    await guardar({ accion: "mostrar", id: "talla", visible: false });
    await guardar({ accion: "publicar" });
    expect(revisar((await definicionDePagina("uy"))!, nuevaUy({ horas: "10a15" })).ok).toBe(true);
  });

  it("dos personas a la vez no se pisan", async () => {
    const x = (texto: string) => cambiarFormulario({ version: 0, cambio: { accion: "agregar", pregunta: { ...NUEVA, texto } } }, ANA, criterios);
    const r = await Promise.all([x("Una"), x("Otra")]);
    expect(r.map((y) => y.ok).sort()).toEqual([false, true]);
    expect((await leerFormulario()).borrador!.nuevas).toHaveLength(1);
  });

  it("solo Administración lo cambia; los demás quedan en la auditoría", async () => {
    const sesion = async (rol: "admin" | "coordinador" | "lector") => {
      const correo = `form.${rol}@tocaunavida.org`;
      await crearUsuario({ usuario: `form.${rol}`, correo, nombre: `Persona ${rol}`, rol, paises: rol === "admin" ? [] : ["uy"], clave: CLAVE }, "pruebas");
      const res = await login(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify({ usuario: correo, clave: CLAVE }), headers: cab() }));
      return /jc_sesion=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
    };
    const pedir = (cuerpo: object, cookie?: string, origin?: string) => cambiar(new Request("http://localhost/api/admin/formulario", { method: "POST", body: JSON.stringify(cuerpo), headers: cab(cookie, origin) }));
    const [admin, coordinador, consulta] = [await sesion("admin"), await sesion("coordinador"), await sesion("lector")];
    const cuerpo = { version: 0, cambio: { accion: "mostrar", id: "talla", visible: false } };
    expect((await pedir(cuerpo)).status).toBe(401);
    expect((await pedir(cuerpo, admin, "https://otro.org")).status).toBe(403);
    for (const c of [coordinador, consulta]) expect((await pedir(cuerpo, c)).status).toBe(403);
    expect((await pedir(cuerpo, admin)).status).toBe(200);
    expect((await pedir(cuerpo, admin)).status).toBe(409);
    expect((await pedir({ version: 1, cambio: { accion: "agregar", pregunta: { ...NUEVA, otra: 1 } } }, admin)).status).toBe(400);
    expect((await pedir({ version: 1, cambio: { accion: "publicar" } }, admin)).status).toBe(200);
    const acciones = (await (await getDb()).collection(COL_AUDITORIA).find({ accion: /^formulario_/ }).toArray()).map((a) => a.accion);
    expect(acciones).toEqual(["formulario_denegado", "formulario_denegado", "formulario_cambiado", "formulario_publicado"]);
  });

  it("si la base falla con el sitio en marcha, la página no se rehace con otro formulario", async () => {
    const real = env.NODE_ENV;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const roto = vi.spyOn(Db.prototype, "collection").mockImplementation(() => { throw new Error("sin base"); });
    try {
      expect(await definicionDePagina("uy")).toBe(DEFINICIONES.uy);
      env.NODE_ENV = "production";
      await expect(definicionDePagina("uy")).rejects.toThrow();
    } finally {
      env.NODE_ENV = real;
      roto.mockRestore();
    }
  });
});
