// Selección final: puntaje, cupos, mínimos, empates, fórmula por ciudad, confirmar y permisos. MongoDB en memoria y datos inventados.
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportarApi } from "@/app/api/admin/seleccion/final/exportar/route";
import { GET as verApi, POST as cambiarApi } from "@/app/api/admin/seleccion/final/route";
import type { Rol } from "@/modules/auth/config/roles";
import { COL_AUDITORIA } from "@/modules/auth/repository";
import { crearUsuario, iniciarSesion } from "@/modules/auth/service";
import { nombreCookie } from "@/modules/auth/sesion";
import { calcular, puntuar, type Candidato, type Mano } from "@/modules/final/calculo";
import Final from "@/modules/final/components/Final";
import { Cupos, errorCupos, errorFormula, FORMULA_INICIAL, Porcentajes, Punto, Reglas, textoCriterios, totalReservado, type Formula, type Pregunta } from "@/modules/final/config";
import { aCsv, aXlsx, lineasDe } from "@/modules/final/exportar";
import { leerFiltros } from "@/modules/final/filtros";
import { COL_FINAL, COL_RESULTADO, leerFinal } from "@/modules/final/repository";
import { cambiar, confirmado, confirmadoDe, contexto, huellaDe, lista, misCiudades, razonDe, verPersona, type Fuente } from "@/modules/final/service";
import { preguntasDeFinal } from "@/modules/inscripcion/panel/paraSeleccion";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { cerrarDb, getDb } from "@/shared/db/mongo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

let mongo: MongoMemoryServer;
const env = process.env as Record<string, string | undefined>;
const id = (n: number) => n.toString(16).padStart(24, "0"), BOG = "col|bogota", CALI = "col|cali", QUITO = "ecu|quito";
const p = (n: number, x: Partial<Candidato> = {}, genero = "masculino", grado = "11"): Candidato => ({ id: id(n), radicado: `R-${n}`, nombre: `Persona ${n}`, pais: "col", lugar: BOG, ciudad: "Bogotá", fechaNacimiento: "2008-05-10", nota: 50, prueba: 50, entrevista: 4, ...x, valores: { genero, grado, ...x.valores } });
const SIN: Formula = { ...FORMULA_INICIAL, puntos: [], reglas: { minimo: 0, maximo: 10, empate: "ent" } };
const Q = (q: number, x: Partial<Cupos> = {}): Cupos => ({ q, muj: 0, nb: 0, col: 0, bac: 0, ...x }), NADA = { manos: new Map<string, Mano>(), empates: [] };
const marca = { motivo: "Un motivo cualquiera", por: "Ana", usuarioId: "a", en: new Date(0) }, ids = (l: { id: string }[]) => l.map((f) => parseInt(f.id, 16));

describe("Cálculo", () => {
  it("suma los porcentajes, lleva la entrevista a 100 y agrega los puntos con su máximo", () => {
    const f = puntuar(FORMULA_INICIAL, p(1, { nota: 80, prueba: 70, entrevista: 3.75 }, "femenino"));
    expect(f).toMatchObject({ base: 73.5, extra: 5, total: 78.5, muj: true, col: true, bac: false });
    const muchos = { ...FORMULA_INICIAL, puntos: [...FORMULA_INICIAL.puntos.filter((x) => x.activo), { id: "emp", nombre: "Emp", pregunta: "emprendimiento", respuestas: ["si"], puntos: 8, activo: true }] };
    expect(puntuar(muchos, p(1, { valores: { emprendimiento: "si" } }, "femenino")).extra).toBe(10);
    expect(puntuar(SIN, p(1, { nota: null, prueba: null, entrevista: 5 })).total).toBe(50);
  });
  it("nueve notas de tres jurados dan lo mismo que la suma sobre 45 llevada a 100", () => {
    const notas = [5, 4, 3, 5, 5, 4, 2, 3, 4], suma = notas.reduce((a, b) => a + b, 0);
    expect(puntuar(SIN, p(1, { entrevista: suma / 9 })).partes.ent!.valor).toBeCloseTo((suma / 45) * 100, 2);
  });
  it("un criterio de una pregunta usa la respuesta que más vale, y 0 si no respondió", () => {
    const f: Formula = { ...SIN, pesos: { nota: 0, pru: 0, ent: 85 }, extras: [{ id: "x1", pregunta: "ingresos", nombre: "Ingresos", peso: 15, valores: { menos1: 100, "1a2": 60 } }] };
    expect(puntuar(f, p(1, { entrevista: 5, valores: { ingresos: "1a2" } })).total).toBe(94);
    expect(puntuar(f, p(1, { entrevista: 5 })).total).toBe(85);
  });
  it("reparte por puntaje, y luego cambia los últimos cupos para cumplir los mínimos", () => {
    const gente = [p(1, { nota: 100 }), p(2, { nota: 90 }), p(3, { nota: 80 }), p(4, { nota: 20 }, "femenino"), p(5, { nota: 10 }, "femenino", "egresado")];
    expect(ids(calcular(SIN, Q(3), NADA, gente).sel)).toEqual([1, 2, 3]);
    const c = calcular(SIN, Q(3, { muj: 1 }), NADA, gente);
    expect(ids(c.sel)).toEqual([1, 2, 4]);
    expect(c.sel.at(-1)).toMatchObject({ por: "min", meta: "muj" });
    expect(ids(calcular(SIN, Q(3, { muj: 1, bac: 1 }), NADA, gente).sel)).toEqual([1, 2, 5].sort());
    expect(ids(c.esp)).toEqual([3, 5]);
  });
  it("quien no llega a la nota mínima no entra ni a la lista, y a quien le falta una nota se le espera", () => {
    const f = { ...SIN, reglas: { ...SIN.reglas, minimo: 3.7 } }, c = calcular(f, Q(5), NADA, [p(1), p(2, { entrevista: 3.6 }), p(3, { entrevista: null }), p(4, { entrevista: 3.7 })]);
    expect([ids(c.sel), ids(c.bajo), c.falta]).toEqual([[1, 4], [2], [id(3)]]);
  });
  it("un cambio a mano manda sobre el puntaje, los mínimos y la nota mínima", () => {
    const f = { ...SIN, reglas: { ...SIN.reglas, minimo: 3.7 } }, gente = [p(1, { nota: 100 }), p(2, { nota: 90 }), p(3, { entrevista: 2 })];
    const c = calcular(f, Q(2), { manos: new Map([[id(3), { ...marca, da: "si" as const }], [id(1), { ...marca, da: "no" as const }]]), empates: [] }, gente);
    expect([ids(c.sel).sort(), ids(c.esp)]).toEqual([[2, 3], [1]]);
    expect(razonDe({ ...c, formula: f } as never, c.esp[0]!, { ...marca, da: "no" }, true, false)).toBe("Salió con un cambio a mano");
  });
  it("un empate se detiene hasta que alguien decida, también entre más de dos; si cambian, se decide otra vez", () => {
    const gente = [p(1, { nota: 100 }), p(2), p(3), p(4)], c = calcular(SIN, Q(3), NADA, gente);
    expect(c.empate).toEqual({ entre: [id(2), id(3), id(4)], cupos: 2 });
    const d = { ...marca, entre: c.empate!.entre, elegidos: [id(3), id(4)] }, r = calcular(SIN, Q(3), { ...NADA, empates: [d] }, gente);
    expect([ids(r.sel), r.empate]).toEqual([[1, 3, 4], null]);
    expect(calcular(SIN, Q(3), { ...NADA, empates: [d] }, [...gente, p(5)]).empate).toMatchObject({ entre: [id(2), id(3), id(4), id(5)] });
    expect(calcular(SIN, Q(3), NADA, [p(1), p(2, { prueba: 60 }), p(3), p(4, { entrevista: 4.5, prueba: 40 })].slice(0, 3)).empate).toBeNull();
  });
  it("un mínimo imposible se decide: seguir por puntaje o dejar cupos libres sin romper otro mínimo", () => {
    const gente = [p(1, { nota: 90 }), p(2, { nota: 80 }), p(3, { nota: 70 }, "femenino"), p(4, { nota: 60 })], c = calcular(SIN, Q(3, { muj: 1, nb: 1 }), NADA, gente);
    expect(c.metas.find((m) => m.meta === "nb")).toMatchObject({ faltan: 1, hay: false });
    const meta = (que: "pun" | "libre", faltaba = "nb1") => ({ ...NADA, meta: { ...marca, que, faltaba } });
    expect(calcular(SIN, Q(3, { muj: 1, nb: 1 }), meta("pun"), gente)).toMatchObject({ decidida: true, libres: 0 });
    const libre = calcular(SIN, Q(3, { muj: 1, nb: 1 }), meta("libre"), gente);
    expect([ids(libre.sel), libre.libres]).toEqual([[1, 3], 1]);
    expect(calcular(SIN, Q(3, { muj: 1, nb: 1 }), meta("pun", "nb2"), gente).decidida).toBe(false);
  });
  it("siempre da lo mismo, sin importar el orden, y nunca pasa de los cupos (200 grupos al azar)", () => {
    let s = 7;
    const r = (n: number) => { s = (s * 48271) % 2147483647; return s % n; };
    for (let v = 0; v < 200; v++) {
      const gente = Array.from({ length: 5 + r(40) }, (_, i) => p(i + 1, { nota: r(20) * 5, prueba: r(5) * 20, entrevista: 1 + r(5) * 0.8 }, ["femenino", "masculino", "no_binario"][r(3)], ["11", "egresado"][r(2)])), q = 1 + r(20), cupos = Q(q, { muj: r(q + 1), col: r(Math.floor(q / 2) + 1), bac: r(Math.floor(q / 2) + 1) });
      const a = calcular(SIN, cupos, NADA, gente), b = calcular(SIN, cupos, NADA, [...gente].reverse());
      expect(ids(a.sel)).toEqual(ids(b.sel));
      expect(a.sel.length).toBe(Math.min(q, gente.length));
      expect(a.sel.length + a.esp.length + a.bajo.length).toBe(gente.length);
      expect(new Set(ids([...a.sel, ...a.esp])).size).toBe(gente.length);
      for (const m of a.metas) if (m.faltan) expect(a.sel.filter((f) => f[m.meta]).length).toBeLessThan(cupos[m.meta]);
    }
  });
});

describe("Reglas de la fórmula y los cupos", () => {
  const preguntas = preguntasDeFinal();
  it("los porcentajes suman 100 y las preguntas existen en todos los países que la usan", () => {
    const pesos = { nota: 10, pru: 30, ent: 45 }, x = { id: "x1", pregunta: "ingresos", nombre: "Ingresos", peso: 15, valores: { menos1: 100 } };
    expect(Porcentajes.safeParse({ pesos, extras: [x] }).success).toBe(true);
    expect(Porcentajes.safeParse({ pesos, extras: [] }).success).toBe(false);
    expect(Porcentajes.safeParse({ pesos: { nota: 10, pru: 30, ent: 30 }, extras: [x, { ...x, id: "x2" }] }).success).toBe(false);
    expect(errorFormula({ extras: [x], puntos: FORMULA_INICIAL.puntos }, preguntas, PAISES)).toBeNull();
    expect(errorFormula({ extras: [{ ...x, pregunta: "genero" }], puntos: [] }, preguntas, PAISES)).toContain("ya no existe");
    expect(errorFormula({ extras: [x], puntos: [] }, preguntas.map((q) => ({ ...q, paises: ["col"] as PaisSlug[] })), PAISES)).toContain("todos los países");
    expect(Punto.safeParse({ ...FORMULA_INICIAL.puntos[1], activo: true }).success).toBe(false);
    expect(Reglas.safeParse({ minimo: 0.5, maximo: 10, empate: "ent" }).success).toBe(false);
    expect(errorCupos(Q(10, { col: 6, bac: 7 }))).toContain("suman 13 y hay 10 cupos");
    expect(textoCriterios(FORMULA_INICIAL)).toBe("Nota académica 10 %, prueba 40 %, entrevista 50 %");
  });
  it("las preguntas sensibles esconden el total, y el género no", () => {
    expect(preguntas.find((q) => q.id === "genero")).toMatchObject({ sensible: true, criterio: false });
    expect(preguntas.find((q) => q.id === "ingresos")).toMatchObject({ sensible: true, criterio: true });
    expect(totalReservado(FORMULA_INICIAL, preguntas)).toBe(false);
    expect(totalReservado({ ...FORMULA_INICIAL, puntos: FORMULA_INICIAL.puntos.map((x) => ({ ...x, activo: true, puntos: 2 })) }, preguntas)).toBe(true);
  });
});

// ---------- Con base de datos ----------

const TODO = { paises: PAISES as readonly PaisSlug[], verSensibles: true }, COORD = { paises: ["col"] as PaisSlug[], verSensibles: false }, ANA = { id: "a".repeat(24), nombre: "Ana" }, JEFE = { gestiona: true, reabre: true };
const FIN = { id: "f3", nombre: "Fase 3", tipo: "entrevista" as const, inicio: "2027-02-23", fin: "2027-03-05", pasa: "Asistir", activa: true }, LUEGO = Date.parse("2027-03-08T15:00:00Z");
let gente: Candidato[] = [], avisadas = false, preguntas: Pregunta[] = [];
const fuente: Fuente = {
  fases: async () => ({ entrevistas: FIN }), gente: async () => ({ candidatos: gente, sinEntrevista: { [BOG]: 2 } }), preguntas: async () => preguntas, avisadas: async () => avisadas,
  lugares: async () => [{ id: BOG, pais: "col", nombre: "Bogotá" }, { id: CALI, pais: "col", nombre: "Cali" }, { id: QUITO, pais: "ecu", nombre: "Quito" }],
};
const hacer = async (a: object, alcance: { paises: readonly PaisSlug[]; verSensibles: boolean } = TODO, permisos = JEFE, ahora = LUEGO) => cambiar(fuente, alcance, permisos, ANA, { revision: (await leerFinal()).revision, ...a } as never, ahora);
const ver = async (lugar: string) => (await contexto(fuente, LUEGO)).ciudades.find((x) => x.lugar.id === lugar)!;
const confirmar = async (lugares: string[], alcance = TODO) => { const c = await contexto(fuente, LUEGO); return hacer({ accion: "confirmar", lugares, huella: huellaDe(c.ciudades.filter((x) => lugares.includes(x.lugar.id))) }, alcance); };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "final_test", SESSION_SECRET: "secreto-de-sesion-para-pruebas-0123456789", NODE_ENV: "test" });
  reiniciarEntorno();
  preguntas = preguntasDeFinal();
});
afterAll(async () => { await cerrarDb(); await mongo?.stop(); });
beforeEach(async () => {
  const db = await getDb();
  await Promise.all([COL_FINAL, COL_RESULTADO, COL_AUDITORIA, "rateLimits"].map((c) => db.collection(c).deleteMany({})));
  avisadas = false;
  gente = [1, 2, 3, 4, 5].map((n) => p(n, { nota: n > 3 ? 50 - n * 10 : 100 - n * 10 }, n > 3 ? "femenino" : "masculino")).concat([p(11, { lugar: QUITO, pais: "ecu", ciudad: "Quito", nota: 70 }), p(12, { lugar: QUITO, pais: "ecu", ciudad: "Quito", nota: 60 })]);
});

describe("En el panel", () => {
  it("antes de terminar las entrevistas se preparan la fórmula y los cupos, pero no hay resultado ni se confirma", async () => {
    const antes = Date.parse("2027-03-01T15:00:00Z");
    expect(await hacer({ accion: "cupos", lugar: BOG, valor: Q(2) }, TODO, JEFE, antes)).toMatchObject({ ok: true });
    const c = await contexto(fuente, antes);
    expect([c.espera, c.ciudades.every((x) => !x.sel.length)]).toEqual(["entrevistas", true]);
    expect(await hacer({ accion: "confirmar", lugares: [BOG], huella: "x" }, TODO, JEFE, antes)).toMatchObject({ ok: false, error: "conflicto" });
    expect((await contexto({ ...fuente, gente: async () => null }, LUEGO)).espera).toBe("fase2");
  });
  it("cada ciudad hereda la general o tiene la suya, y al confirmarla se congela", async () => {
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2) });
    await hacer({ accion: "cupos", lugar: QUITO, valor: Q(1) });
    const nueva = { pesos: { nota: 0, pru: 0, ent: 100 }, extras: [] };
    expect(await hacer({ accion: "porcentajes", lugar: QUITO, valor: nueva })).toMatchObject({ ok: false, mensaje: expect.stringContaining("Primero crea") });
    await hacer({ accion: "crearPropia", lugar: QUITO });
    await hacer({ accion: "porcentajes", lugar: QUITO, valor: { pesos: { nota: 40, pru: 20, ent: 40 }, extras: [] } });
    expect([(await ver(BOG)).origen, (await ver(QUITO)).origen]).toEqual(["general", "propia"]);
    expect(await confirmar([QUITO])).toMatchObject({ ok: true, aviso: expect.stringContaining("No se envió ningún correo") });
    const antes = (await ver(QUITO)).sel[0]!.total;
    expect(await hacer({ accion: "usarGeneral", lugar: QUITO })).toMatchObject({ ok: false, error: "conflicto" });
    await hacer({ accion: "porcentajes", lugar: null, valor: nueva });
    gente = gente.map((x) => (x.lugar === QUITO ? { ...x, nota: 0 } : x));
    expect((await ver(QUITO)).sel[0]!.total).toBe(antes);
    expect((await ver(BOG)).formula.pesos.ent).toBe(100);
    // Quitarle el cupo a alguien de una ciudad confirmada tampoco se puede.
    expect(await hacer({ accion: "mano", id: id(11), da: "no", motivo: "Un motivo cualquiera" })).toMatchObject({ ok: false, error: "conflicto" });
  });
  it("lo que cambió entre ver y confirmar detiene la confirmación", async () => {
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2) });
    const c = await contexto(fuente, LUEGO), huella = huellaDe([c.ciudades.find((x) => x.lugar.id === BOG)!]);
    gente = gente.map((x) => (x.id === id(5) ? { ...x, nota: 100, entrevista: 5 } : x));
    expect(await hacer({ accion: "confirmar", lugares: [BOG], huella })).toMatchObject({ ok: false, mensaje: expect.stringContaining("cambió") });
    expect(await (await getDb()).collection(COL_RESULTADO).countDocuments()).toBe(0);
    const { revision } = await leerFinal(), dos = await Promise.all([3, 4].map((q) => hacer({ accion: "cupos", lugar: BOG, valor: Q(q), revision })));
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
  });
  it("con una nota pendiente, un empate o un mínimo sin decidir no se confirma", async () => {
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2, { nb: 1 }) });
    gente[4] = { ...gente[4]!, entrevista: null };
    expect((await ver(BOG)).avisos).toEqual(["falta", "meta"]);
    expect(await confirmar([BOG])).toMatchObject({ ok: false });
    gente[4] = { ...gente[4]!, entrevista: 4 };
    expect(await hacer({ accion: "meta", lugar: BOG, que: "libre", motivo: "No hay nadie de ese grupo" })).toMatchObject({ ok: true });
    const x = await ver(BOG);
    expect([lista(x), x.libres, x.sel.length]).toEqual([true, 1, 1]);
    expect(await confirmar([BOG])).toMatchObject({ ok: true });
    expect(await ver(BOG)).toMatchObject({ libres: 1, confirmada: { por: "Ana", sel: 1 } });
  });
  it("un cambio a mano pide motivo, dice a quién afecta y se puede quitar", async () => {
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2) });
    expect(await verPersona(fuente, TODO, id(5), LUEGO)).toMatchObject({ conCupo: false, puesto: 3, efecto: "Para darle el cupo, Persona 2 vuelve a la lista de espera.", edad: 18 });
    expect(await hacer({ accion: "mano", id: id(5), da: "si", motivo: "Un motivo cualquiera" })).toMatchObject({ ok: true });
    expect(ids((await ver(BOG)).sel).sort()).toEqual([1, 5]);
    expect((await leerFinal()).historial.at(-1)).toMatchObject({ por: "Ana", motivo: "Un motivo cualquiera" });
    expect(await hacer({ accion: "mano", id: id(5), da: "no", motivo: "Un motivo cualquiera" })).toMatchObject({ ok: false });
    await hacer({ accion: "quitarMano", id: id(5) });
    expect(ids((await ver(BOG)).sel)).toEqual([1, 2]);
  });
  it("reabrir borra el resultado guardado, y no se puede si ya se avisó", async () => {
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2) });
    await confirmar([BOG]);
    expect(await confirmado()).toEqual([{ lugar: BOG, sel: [id(1), id(2)], esp: [id(3), id(4), id(5)], bajo: [] }]);
    expect(await confirmadoDe(id(3))).toMatchObject({ grupo: "esp", por: "Ana" });
    const reabrir = { accion: "reabrir", lugar: BOG, motivo: "Un motivo cualquiera" };
    expect(await hacer(reabrir, COORD, { gestiona: true, reabre: false })).toMatchObject({ error: "sin_permiso" });
    avisadas = true;
    expect(await hacer(reabrir)).toMatchObject({ ok: false, mensaje: expect.stringContaining("ya se enviaron") });
    avisadas = false;
    expect(await hacer(reabrir)).toMatchObject({ ok: true });
    expect([await confirmado(), await confirmadoDe(id(3)), await (await getDb()).collection(COL_RESULTADO).countDocuments()]).toEqual([[], null, 0]);
  });
  it("tampoco se puede reabrir si solo se avisó a quien quedó bajo la nota mínima", async () => {
    gente[4] = { ...gente[4]!, entrevista: 2 };
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2) });
    expect(await confirmar([BOG])).toMatchObject({ ok: true });
    expect((await confirmado())[0]).toMatchObject({ bajo: [id(5)] });
    const reabrir = (aviso: number) => leerFinal().then(({ revision }) => cambiar({ ...fuente, avisadas: async (l) => l.includes(id(aviso)) }, TODO, JEFE, ANA, { accion: "reabrir", lugar: BOG, motivo: "Un motivo cualquiera", revision } as never, LUEGO));
    expect(await reabrir(5)).toMatchObject({ ok: false, mensaje: expect.stringContaining("ya se enviaron") });
    // De otra ciudad: no detiene a esta.
    expect(await reabrir(11)).toMatchObject({ ok: true });
  });
  it("coordinación solo toca sus países y no ve datos sensibles", async () => {
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2, { muj: 1 }) });
    const c = await contexto(fuente, LUEGO);
    expect(misCiudades(c, COORD).map((x) => x.lugar.id)).toEqual([BOG, CALI]);
    expect(await hacer({ accion: "cupos", lugar: QUITO, valor: Q(2) }, COORD)).toMatchObject({ error: "no_encontrado" });
    expect(await hacer({ accion: "reglas", lugar: null, valor: SIN.reglas }, COORD)).toMatchObject({ error: "sin_permiso" });
    expect(await hacer({ accion: "mano", id: id(11), da: "si", motivo: "Un motivo cualquiera" }, COORD)).toMatchObject({ error: "no_encontrado" });
    expect(await verPersona(fuente, COORD, id(11), LUEGO)).toBeNull();
    const suya = (await verPersona(fuente, COORD, id(4), LUEGO))!, jefe = (await verPersona(fuente, TODO, id(4), LUEGO))!;
    expect([suya.partes, suya.puntos, suya.razon.includes("mujeres")]).toEqual([null, [], false]);
    expect(jefe.partes).toHaveLength(3);
    await hacer({ accion: "puntos", lugar: null, valor: [{ id: "dis", nombre: "Discapacidad", pregunta: "poblaciones", respuestas: ["discapacidad"], puntos: 3, activo: true }] });
    expect([(await verPersona(fuente, COORD, id(4), LUEGO))!.total, (await verPersona(fuente, TODO, id(4), LUEGO))!.total]).toEqual([null, expect.any(Number)]);
    const pagina = async (alcance: typeof COORD, exporta: boolean) => renderToStaticMarkup(await Final({ fuente: { ...fuente, fases: async () => ({}) }, alcance, filtros: leerFiltros({ vista: "resultado", ciudad: BOG }), permisos: { gestiona: true, reabre: false, exporta, correos: false } }));
    const html = await pagina(COORD, false);
    expect(html).toContain("Persona 1");
    for (const x of ["Adicionales", "Puntaje</th>", "Exportar"]) expect(html).not.toContain(x);
    expect(await pagina({ ...TODO } as never, true)).toContain("Adicionales");
  });
  it("los tres pasos se dibujan para quien edita y para quien consulta", async () => {
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2, { muj: 1 }) });
    for (const gestiona of [true, false]) for (const [q, texto] of [[{}, "Ejemplo de cálculo"], [{ ciudad: BOG }, "sigue la general"], [{ vista: "cupos" }, "Mín. mujeres"], [{ vista: "resultado" }, "Lista para confirmar"], [{ vista: "resultado", ciudad: BOG, lista: "esp" }, "Así queda el grupo"]] as const) {
      const html = renderToStaticMarkup(await Final({ fuente: { ...fuente, fases: async () => ({}) }, alcance: TODO, filtros: leerFiltros(q), permisos: { gestiona, reabre: gestiona, exporta: gestiona, correos: gestiona } }));
      expect(html).toContain(texto);
      expect(html.includes("sin cambiarla")).toBe(!gestiona);
      if (!gestiona) expect(html).not.toMatch(/Editar|Confirmar |Decidir/);
    }
  });
  it("el archivo trae el detalle y no ejecuta fórmulas", async () => {
    gente[0] = { ...gente[0]!, nombre: "=1+1" };
    await hacer({ accion: "cupos", lugar: BOG, valor: Q(2) });
    const c = await contexto(fuente, LUEGO), l = lineasDe(c, misCiudades(c, TODO)), csv = aCsv(l);
    expect(csv.split("\r\n")).toHaveLength(9);
    expect(csv).toContain("Con cupo;1;R-1;'=1+1");
    expect((await aXlsx(l)).length).toBeGreaterThan(1000);
  });
});

describe("Rutas", () => {
  const ORIGEN = "http://localhost:3000";
  let ip = 0;
  async function sesion(rol: Rol, paises: PaisSlug[] = [...PAISES]): Promise<string> {
    const correo = `fin.${new ObjectId().toHexString()}@tocaunavida.org`, u = await crearUsuario({ correo, nombre: "Persona Prueba", rol, paises, clave: "Clave-de-prueba-22" }, "pruebas");
    if (!u.ok) throw new Error(JSON.stringify(u));
    const r = await iniciarSesion({ usuario: correo, clave: "Clave-de-prueba-22" }, { ip: `10.8.0.${++ip}` });
    if (!r.ok || !("token" in r)) throw new Error(JSON.stringify(r));
    return `${nombreCookie()}=${r.token as string}`;
  }
  const pedir = (cookie: string, cuerpo: object, origen = ORIGEN) => cambiarApi(new Request(`${ORIGEN}/api/admin/seleccion/final`, { method: "POST", headers: { origin: origen, host: "localhost:3000", cookie, "content-type": "application/json" }, body: JSON.stringify(cuerpo) }));
  const CREAR = { accion: "cupos", revision: 0, lugar: "col|bogota", valor: Q(2) };
  it("cambia quien gestiona, exporta solo administración, y el intento queda registrado", async () => {
    const [admin, dir, coord, mon] = await Promise.all((["admin", "direccion", "coordinador", "lector"] as const).map((r) => sesion(r)));
    expect((await pedir("", CREAR)).status).toBe(401);
    expect((await pedir(admin!, CREAR, "https://otro.test")).status).toBe(403);
    expect((await pedir(mon!, CREAR)).status).toBe(403);
    expect((await pedir(admin!, { ...CREAR, raro: 1 })).status).toBe(400);
    expect((await pedir(coord!, { ...CREAR, revision: 9 })).status).toBe(409);
    expect((await pedir(coord!, { accion: "reabrir", revision: 0, lugar: "col|bogota", motivo: "Un motivo cualquiera" })).status).toBe(403);
    const exportar = (cookie: string) => exportarApi(new Request(`${ORIGEN}/api/admin/seleccion/final/exportar?formato=csv`, { headers: { cookie } }));
    expect((await Promise.all([admin!, dir!, coord!, mon!].map(exportar))).map((r) => r.status)).toEqual([200, 403, 403, 403]);
    expect((await verApi(new Request(`${ORIGEN}/api/admin/seleccion/final?id=${id(1)}`, { headers: { cookie: mon! } }))).status).toBe(404);
    expect((await verApi(new Request(`${ORIGEN}/api/admin/seleccion/final?id=x`, { headers: { cookie: mon! } }))).status).toBe(400);
    const db = await getDb();
    expect(await db.collection(COL_AUDITORIA).countDocuments({ accion: "final_denegado" })).toBe(2);
  });
});
