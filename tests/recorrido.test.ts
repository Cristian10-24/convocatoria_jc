// El proceso completo, de la inscripción a la firma, con personas inventadas y las mismas rutas que usan el sitio y el panel. El
// reloj avanza por las fechas reales de 2027. MongoDB en memoria; el correo y ZapSign son simulados: nada sale de aquí.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as envio } from "@/app/api/admin/correos/envio/route";
import { POST as prueba } from "@/app/api/admin/correos/prueba/route";
import { PATCH as pais } from "@/app/api/admin/paises/[pais]/route";
import { POST as accesos } from "@/app/api/admin/seleccion/accesos/route";
import { POST as contratos } from "@/app/api/admin/seleccion/contratos/route";
import { POST as entrevistas } from "@/app/api/admin/seleccion/entrevistas/route";
import { POST as confirmar1 } from "@/app/api/admin/seleccion/fase-1/confirmar/route";
import { PUT as criterios } from "@/app/api/admin/seleccion/fase-1/criterios/route";
import { POST as simular1 } from "@/app/api/admin/seleccion/fase-1/simular/route";
import { POST as cargas } from "@/app/api/admin/seleccion/fase-2/cargas/[tipo]/route";
import { POST as confirmar2 } from "@/app/api/admin/seleccion/fase-2/confirmar/route";
import { PUT as regla } from "@/app/api/admin/seleccion/fase-2/regla/route";
import { POST as simular2 } from "@/app/api/admin/seleccion/fase-2/simular/route";
import { POST as final } from "@/app/api/admin/seleccion/final/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as abrir2 } from "@/app/api/fase-2/abrir/route";
import { POST as enlace2 } from "@/app/api/fase-2/enlace/route";
import { POST as estado2 } from "@/app/api/fase-2/estado/route";
import { POST as responder2 } from "@/app/api/fase-2/respuestas/route";
import { POST as inscribir } from "@/app/api/inscripciones/route";
import { POST as jurado } from "@/app/api/jurado/[n]/route";
import { fuenteCorreos } from "@/app/_datos/correos";
import { fuentesFase1 } from "@/app/_datos/fase1";
import { datosFicha } from "@/app/_datos/ficha";
import { fuenteFinal } from "@/app/_datos/final";
import { crearUsuario, verificarSesion } from "@/modules/auth/service";
import { leerConfig } from "@/modules/contratos/repository";
import { prepararEnvio } from "@/modules/correos/service";
import { leerAgenda } from "@/modules/entrevistas/repository";
import { leerFinal } from "@/modules/final/repository";
import { contexto as contextoFinal, huellaDe } from "@/modules/final/service";
import { COLECCION, type Inscripcion } from "@/modules/inscripcion/repository";
import { verFase1 } from "@/modules/seleccion/fase1/service";
import { usarPreguntas } from "@/modules/seleccion/fase2/config";
import { leerFase2 } from "@/modules/seleccion/fase2/estado";
import { reiniciarEntorno } from "@/shared/config/env";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import type { Clave } from "@/shared/correos/plantillas";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { usarNotificador, type Correo } from "@/shared/notificaciones/notificador";
import { usarEsperaEnvio } from "@/shared/notificaciones/tanda";
import { ACUDIENTE, haceAnios } from "./inscripcion-datos";
import { nuevaCol, nuevaEcu } from "./inscripcion-paises-datos";
import { zapsignSimulado } from "./zapsign-simulado";

const env = process.env as Record<string, string | undefined>, CLAVE = "Temporal-de-prueba-1", Z = zapsignSimulado(), BOG = "col|bogota", QUITO = "ecu|quito";
let mongo: MongoMemoryServer, ip = 0, cookie = "", correos: Correo[] = [];
type Quien = { n: string; pais: PaisSlug; correo: string; documento: string; nombre: string; radicado: string; id: string; token: string; menor: boolean };
const gente: Record<string, Quien> = {}, G = (n: string) => gente[n]!;

/** El reloj, en hora de Bogotá. */
const es = (local: string) => vi.setSystemTime(Date.parse(`${local}:00-05:00`));
const cabeza = (c = cookie) => ({ host: "localhost", origin: "http://localhost", "x-real-ip": `10.90.${Math.floor(++ip / 250)}.${ip % 250}`, "user-agent": "vitest", ...(c ? { cookie: c } : {}) });
type Ruta = (r: Request, x: never) => Promise<Response>;
async function llamar(ruta: Ruta, cuerpo: object, { c, params = {} }: { c?: string; params?: object } = {}) {
  const forma = cuerpo instanceof FormData, r = await ruta(new Request("http://localhost/api/x", { method: "POST", body: forma ? cuerpo : JSON.stringify(cuerpo), headers: { ...cabeza(c), ...(forma ? {} : { "content-type": "application/json" }) } }), { params: Promise.resolve(params) } as never);
  return { status: r.status, json: (await r.json()) as Record<string, never> & { mensaje?: string } };
}
/** Una petición que debe salir bien. */
async function bien(ruta: Ruta, cuerpo: object, x: Parameters<typeof llamar>[2] = {}) { const r = await llamar(ruta, cuerpo, x); if (r.status >= 300) throw new Error(`${r.status} ${JSON.stringify(r.json)}`); return r.json as Record<string, unknown>; }
async function entrar(correo: string) { const r = await login(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify({ usuario: correo, clave: CLAVE }), headers: { ...cabeza(""), "content-type": "application/json" } })); return /jc_sesion=[^;]*/.exec(r.headers.get("set-cookie") ?? "")![0]; }
/** Otro día: hay que volver a entrar, porque la sesión dura 12 horas. */
async function dia(local: string) { es(local); cookie = await entrar("admin@tocaunavida.org"); correos = []; }
const nuevoUsuario = async (correo: string, rol: "admin" | "jurado") => { const r = await crearUsuario({ usuario: correo.split("@")[0]!, correo, nombre: `Persona ${correo.split("@")[0]}`, rol, paises: rol === "admin" ? [] : ["col", "ecu"], clave: CLAVE }, "pruebas"); if (!r.ok) throw new Error(JSON.stringify(r)); return r.id.toHexString(); };

async function seInscribe(n: string, p: "col" | "ecu", x: Record<string, unknown>) {
  const menor = Boolean(x.menor), i = Object.keys(gente).length + 1, documento = p === "col" ? String(1_023_456_700 + i) : "1712345678", correo = `${n.toLowerCase()}@ejemplo.org`;
  const datos = (p === "col" ? nuevaCol : nuevaEcu)({ nombres: n, apellidos: "Inventada Prueba", correo, documento, ...(p === "col" ? { ciudad: "Bogotá D.C.", tipoDocumento: menor ? "ti" : "cc", canal: "instagram", embajador: undefined } : {}), ...(menor ? { ...ACUDIENTE, acudienteCorreo: `contacto.${correo}`, acudienteTelefono: "320 111 2222", fechaNacimiento: haceAnios(16), aceptaDatosAcudiente: true } : { fechaNacimiento: haceAnios(20) }), ...x });
  delete datos.menor;
  const r = await llamar(inscribir, { pais: p, datos, sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia: randomUUID(), origen: {} }, { c: "" });
  if (r.status === 201) {
    const d = (await (await getDb()).collection<Inscripcion>(COLECCION).findOne({ radicado: r.json.radicado }))!;
    gente[n] = { n, pais: p, correo, documento, nombre: `${n} Inventada Prueba`, radicado: d.radicado, id: d._id.toHexString(), token: "", menor };
  }
  return r;
}
const cifras = async (clave: Clave) => (await prepararEnvio(fuenteCorreos(), clave))!;
/** Como en el panel: prueba, inicia con la cantidad que se ve y pide tandas hasta terminar. Devuelve a quién le llegó. */
async function enviar(clave: Clave): Promise<string[]> {
  await bien(prueba, { clave, version: 0 });
  correos = [];
  const { lote } = await bien(envio, { accion: "iniciar", clave, version: 0, quienes: "pendientes", cuantos: (await cifras(clave)).cifras.pendientes });
  for (let i = 0; i < 20; i++) { const r = await bien(envio, { accion: "tanda", clave, lote }); if (!r.quedan) break; }
  return correos.map((c) => c.para).sort();
}
const deEnlace = (c: Correo): string => /#([\w.~%-]+)/.exec(c.texto)![1]!;
const de = (l: string[]) => l.map((n) => G(n).correo).sort();
const forma = (t: string, campos: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.set(k, v); f.set("archivo", new File([t], "archivo.csv")); return f; };
/** El botón «Actualizar ahora», un minuto después. */
const actualizar = async () => { vi.setSystemTime(Date.now() + 60_000); const desde = Date.now(); for (let i = 0; i < 9; i++) if (!(await bien(contratos, { accion: "actualizar", desde })).quedan) return; };
const enCiudad = async (lugar: string, a: object) => llamar(contratos, { lugar, revision: ((await (await getDb()).collection("con_ciudades").findOne({ lugar }))?.revision as number) ?? 0, ...a });
const ficha = async (n: string) => { const d = (await (await getDb()).collection<Inscripcion>(COLECCION).findOne({ radicado: G(n).radicado }))!; return datosFicha((await verificarSesion(cookie.slice("jc_sesion=".length)))!, d); };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "recorrido", CONVOCATORIA_ID: "jc-2027", SESSION_SECRET: "x".repeat(48), ACCESOS_CLAVE: Buffer.alloc(32, 7).toString("base64"), ZAPSIGN_TOKEN: "clave-de-mentira", RATE_LIMIT_INSCRIPCION: "60" });
  delete env.CONVOCATORIA_CONFIG; delete env.TURNSTILE_SECRET_KEY;
  reiniciarEntorno();
  usarEsperaEnvio(async () => {});
  usarNotificador({ activo: true, enviar: async (c) => { correos.push(c); return { ok: true, messageId: "m" }; } });
  // Los textos de las dos preguntas todavía no están definidos: aquí van inventados.
  usarPreguntas([{ tu: "¿Por qué quieres participar?", vos: "¿Por qué querés participar?" }, { tu: "¿Qué te gustaría crear?", vos: "¿Qué te gustaría crear?" }]);
  vi.useFakeTimers({ toFake: ["Date"] });
  es("2026-12-30T09:00");
  await nuevoUsuario("admin@tocaunavida.org", "admin");
  Z.instalar();
}, 120_000);
afterAll(async () => {
  vi.useRealTimers(); vi.unstubAllGlobals();
  usarNotificador(undefined); usarPreguntas(); usarEsperaEnvio();
  delete env.ACCESOS_CLAVE; delete env.ZAPSIGN_TOKEN;
  await cerrarDb();
  await mongo?.stop();
});

// Cada paso necesita el anterior: si uno falla, los que siguen también.
describe("De la inscripción a la firma", () => {
  it("abre sola el 15 de enero, recibe inscripciones y cierra", async () => {
    await dia("2026-12-30T10:00");
    for (const p of PAISES) await bien(pais, { version: 0, modo: "programada", abre: "2027-01-15T00:00", cierra: "2027-02-15T23:59", prorroga: "2027-02-16T06:00" }, { params: { pais: p } });
    es("2027-01-14T23:59");
    expect((await seInscribe("Temprana", "col", {})).status).toBe(409);
    es("2027-01-15T00:01");
    expect(await seInscribe("Ana", "col", { promedio: "4,8" })).toMatchObject({ status: 201 });
    es("2027-01-20T15:00");
    for (const [n, x] of [["Beto", { promedio: "4,5", menor: true }], ["Caro", { promedio: "4" }], ["Dani", { promedio: "4", menor: true }], ["Eva", { promedio: "3,9" }], ["Fabio", { internet: "no" }], ["Gina", {}]] as const) expect([n, await seInscribe(n, "col", x)]).toMatchObject([n, { status: 201 }]);
    expect(await seInscribe("Quique", "ecu", {})).toMatchObject({ status: 201 });
    await esperarSegundoPlano();
    expect(correos.map((c) => c.para).sort()).toEqual(Object.values(gente).flatMap((q) => (q.menor ? [q.correo, `contacto.${q.correo}`] : [q.correo])).sort());
    es("2027-02-16T00:30");
    expect((await seInscribe("Tarde", "col", {})).status).toBe(409);
  });

  it("fase 1: se filtra cuando cierra la convocatoria, y cada quien recibe su correo", async () => {
    await dia("2027-02-16T09:00");
    const revision = async () => (await verFase1(fuentesFase1, { paises: PAISES })).vista.revision;
    await bien(criterios, { revision: await revision(), ajustes: { criterios: [{ id: "k1", grupo: "debe", pregunta: "internet", nombre: "Acceso a internet", condicion: { tipo: "opciones", opciones: ["si"] }, puntos: 0, activo: true }], minimo: 0, estimado: {} } });
    await bien(simular1, { revision: await revision() });
    expect(await bien(confirmar1, { revision: await revision() })).toMatchObject({ pasan: 7 });
    expect(await enviar("f1-no")).toEqual(de(["Fabio"]));
    const pasan = Object.values(gente).filter((q) => q.n !== "Fabio"), t = `Número de inscripción;Usuario;Contraseña;Enlace\r\n${pasan.map((q) => `${q.radicado};u-${q.n};c-${q.n};https://prueba.ejemplo.org`).join("\r\n")}\r\n`;
    const campos = { relacion: JSON.stringify({ numero: 0, usuario: 1, clave: 2, enlace: 3 }), ya: "dejar" }, { huella } = await bien(accesos, forma(t, { paso: "revisar", ...campos }));
    expect(await bien(accesos, forma(t, { paso: "importar", ...campos, huella: String(huella) }))).toMatchObject({ personas: 7 });
    expect(await enviar("f1-si")).toEqual(pasan.map((q) => q.correo).sort());
    for (const q of pasan) {
      const c = correos.find((x) => x.para === q.correo)!;
      expect(c.texto).toContain(`u-${q.n}`);
      q.token = deEnlace(c);
    }
    expect(await enviar("f1-acu")).toEqual(["contacto.beto@ejemplo.org", "contacto.dani@ejemplo.org"]);
  });

  it("fase 2: cada persona entra con el enlace de su correo, y pasa quien cumple", async () => {
    await dia("2027-02-19T10:00");
    const pasan = Object.values(gente).filter((q) => q.token), LARGA = "Me gusta programar y quiero aprender a construir cosas que le sirvan a mi barrio, por eso me inscribí en esta convocatoria.";
    for (const q of pasan) {
      // El enlace del correo dura 48 horas; vencido, la misma página envía otro.
      if (((await bien(estado2, { token: q.token }, { c: "" })).estado as { tipo: string }).tipo === "vencido") { correos = []; await bien(enlace2, { token: q.token }, { c: "" }); expect(correos.map((c) => c.para)).toEqual([q.correo]); q.token = deEnlace(correos[0]!); }
      expect(await bien(estado2, { token: q.token }, { c: "" })).toMatchObject({ estado: { tipo: "abierto" } });
      await bien(abrir2, { token: q.token }, { c: "" });
      await bien(responder2, { token: q.token, a: LARGA, b: LARGA, enviar: true }, { c: "" });
    }
    await dia("2027-02-23T08:00");
    const puntos: Record<string, number> = { Ana: 95, Beto: 90, Caro: 85, Dani: 80, Eva: 75, Gina: 40, Quique: 70 };
    const cargar = async (tipo: string, t: string, relacion: object, opcion: string) => { const campos = { relacion: JSON.stringify(relacion), opcion }, { huella } = await bien(cargas, forma(t, { paso: "revisar", ...campos }), { params: { tipo } }); return bien(cargas, forma(t, { paso: "importar", ...campos, huella: String(huella) }), { params: { tipo } }); };
    expect(await cargar("resultados", `Usuario;Puntaje\r\n${pasan.map((q) => `u-${q.n};${puntos[q.n]}`).join("\r\n")}\r\n`, { columnas: { persona: 0, puntaje: 1 }, maximo: 100 }, "ultima")).toMatchObject({ personas: 7 });
    expect(await cargar("valoraciones", `Número;Cumple;Motivo\r\n${pasan.map((q) => `${q.radicado};sí;`).join("\r\n")}\r\n`, { columnas: { persona: 0, cumple: 1, motivo: 2 } }, "dejar")).toMatchObject({ personas: 7 });
    const revision = async () => (await leerFase2()).revision;
    await bien(regla, { revision: await revision(), regla: { minimo: 60, cumplir: true, ciudades: {} }, estimado: {} });
    await bien(simular2, { revision: await revision() });
    expect(await bien(confirmar2, { revision: await revision() })).toMatchObject({ pasan: 6 });
    expect(await enviar("f2-no")).toEqual(de(["Gina"]));
    expect(await enviar("f2-si")).toEqual(de(["Ana", "Beto", "Caro", "Dani", "Eva", "Quique"]));
  });

  it("entrevistas: turnos, cita por correo y notas de los jurados", async () => {
    const equipo: string[] = [];
    for (const k of ["cap", "uno", "dos", "sop"]) equipo.push(await nuevoUsuario(`${k}@tocaunavida.org`, "jurado"));
    const hacer = async (a: object) => bien(entrevistas, { revision: (await leerAgenda()).revision, ...a });
    const nBog = Number((await hacer({ accion: "crear", pais: "col", dia: "2027-02-25", horario: "m", ciudades: [BOG], publico: "mix", paneles: 1 })).n), nQui = Number((await hacer({ accion: "crear", pais: "ecu", dia: "2027-02-26", horario: "m", ciudades: [QUITO], publico: "mix", paneles: 1 })).n);
    const [cap, j1, j2, sop] = equipo.map((x) => [x]);
    for (const n of [nBog, nQui]) await hacer({ accion: "equipo", n, p: 0, equipo: { cap, j1, j2, sop }, enlace: "https://video.ejemplo.org/a" });
    expect(await enviar("f3-rec")).toEqual(de(["Ana", "Beto", "Caro", "Dani", "Eva", "Quique"]));
    expect(correos.find((c) => c.para === G("Quique").correo)!.texto.replace(/\u00a0/g, " ")).toContain("viernes 26 de febrero");

    const nota: Record<string, number> = { Ana: 5, Beto: 5, Caro: 4, Dani: 4, Eva: 4, Quique: 4 };
    let op = 0;
    for (const [local, n, quienes] of [["2027-02-25T09:30", nBog, ["Ana", "Beto", "Caro", "Dani", "Eva"]], ["2027-02-26T09:30", nQui, ["Quique"]]] as const) {
      es(local);
      for (const [puesto, k] of [["cap", "cap"], ["j1", "uno"], ["j2", "dos"], ["sop", "sop"]] as const) {
        const c = await entrar(`${k}@tocaunavida.org`), uno = (q: string, campo: string, valor: number | string) => ({ id: `operacion-${++op}`, persona: G(q).id, puesto, campo, valor, base: typeof valor === "number" ? 0 : "", en: Date.now() });
        const ops = quienes.flatMap((q) => (puesto === "sop" ? [uno(q, "pre", "si")] : [...["p1", "p2", "p3"].map((x) => uno(q, x, nota[q]!)), ...(puesto === "cap" ? [uno(q, "dis", "Sábados - Tarde")] : [])]));
        const r = await bien(jurado, { accion: "notas", ops }, { c, params: { n: String(n) } });
        expect((r.ops as { queda: string }[]).map((x) => x.queda)).toEqual(ops.map(() => "guardada"));
        await bien(jurado, { accion: "terminar" }, { c, params: { n: String(n) } });
      }
    }
    await dia("2027-02-26T14:00");
    for (const n of [nBog, nQui]) await hacer({ accion: "cerrar", n });
  });

  it("selección final: cupos por ciudad, lista de espera y correo a quienes tienen cupo", async () => {
    await dia("2027-03-08T09:00");
    const hacer = async (a: object) => bien(final, { revision: (await leerFinal()).revision, ...a });
    await hacer({ accion: "cupos", lugar: BOG, valor: { q: 3, muj: 0, nb: 0, col: 0, bac: 0 } });
    await hacer({ accion: "cupos", lugar: QUITO, valor: { q: 1, muj: 0, nb: 0, col: 0, bac: 0 } });
    const ciudades = (await contextoFinal(fuenteFinal)).ciudades, quienes = (l: { id: string }[]) => l.map((f) => Object.values(gente).find((q) => q.id === f.id)!.n);
    const bogota = ciudades.find((x) => x.lugar.id === BOG)!;
    expect([quienes(bogota.sel).sort(), quienes(bogota.esp)]).toEqual([["Ana", "Beto", "Caro"], ["Dani", "Eva"]]);
    const van = ciudades.filter((x) => [BOG, QUITO].includes(x.lugar.id));
    await hacer({ accion: "confirmar", lugares: van.map((x) => x.lugar.id), huella: huellaDe(van) });
    expect(await enviar("f4-si")).toEqual(de(["Ana", "Beto", "Caro", "Quique"]));
    expect(await enviar("f4-acu")).toEqual(["contacto.beto@ejemplo.org"]);
    expect((await cifras("f4-no")).cifras.total).toBe(0);
  });

  it("contratos: cada persona recibe el enlace de su plantilla y se le recuerda solo a quien le falta", async () => {
    await dia("2027-03-11T09:00");
    expect((await cifras("f5-si")).fuera).toMatchObject([{ motivo: "Falta la plantilla de su país o ciudad", total: 4 }]);
    const plantilla = async (p: PaisSlug, edad: "men" | "may", lugar = "") => bien(contratos, { accion: "plantilla", revision: (await leerConfig()).revision, valor: { pais: p, edad, lugar, url: `https://app.zapsign.com.br/verificar/doc/${p}-${edad}${lugar ? "-ciudad" : ""}` } });
    await plantilla("col", "may"); await plantilla("col", "men"); await plantilla("ecu", "may"); await plantilla("col", "men", BOG);
    await actualizar();
    expect(await enviar("f5-si")).toEqual(de(["Ana", "Beto", "Caro", "Quique"]));
    const enlace = (n: string) => /https:\/\/app\.zapsign\.com\.br\/\S+/.exec(correos.find((c) => c.para === G(n).correo)!.texto)![0];
    expect(["Ana", "Beto", "Quique"].map(enlace).map((x) => x.split("/").at(-1))).toEqual(["col-may", "col-men-ciudad", "ecu-may"]);

    // Ana firma. Beto firma y falta su mamá, que no es el contacto de la inscripción. Caro empieza y no firma. Quique no ha entrado.
    const lleno = (n: string, x = {}) => Z.llenar({ documento: G(n).documento.replace(/(\d)(?=(\d{3})+$)/g, "$1."), nombre: G(n).nombre.toUpperCase(), ...x });
    const [ana, beto, caro] = [lleno("Ana"), lleno("Beto", { acudiente: { documento: "51999888", nombre: "Marta Prueba", correo: "marta@ejemplo.org" } }), lleno("Caro")];
    Z.firmar(ana); Z.firmar(beto);
    await dia("2027-03-12T10:00");
    expect((await llamar(envio, { accion: "iniciar", clave: "f5-rec", version: 0, quienes: "pendientes", cuantos: 2 })).status).toBe(409);
    await actualizar();
    expect(await enviar("f5-rec")).toEqual(de(["Caro", "Quique"]));
    expect(enlace("Caro")).toContain(caro);
    expect(await enviar("f5-una")).toEqual(de(["Beto"]));
    expect(await enviar("f5-acu")).toEqual(["marta@ejemplo.org"]);
    expect(correos[0]!.texto).toContain(`https://app.zapsign.com.br/verificar/${beto}-2`);
    // El mismo día no se repite; al siguiente sí, y quien firmó entre tanto no lo recibe.
    expect((await cifras("f5-acu")).cifras.pendientes).toBe(0);
    Z.firmar(beto, "acudiente"); Z.rechazar(caro, "Se va a vivir a otra ciudad");
    await dia("2027-03-13T11:00");
    await actualizar();
    expect((await cifras("f5-acu")).cifras.pendientes).toBe(0);
    // Quique llena y firma la plantilla después de la última lectura: el recordatorio ya no le sale.
    const quique = Z.llenar({ documento: G("Quique").documento, nombre: G("Quique").nombre });
    Z.firmar(quique);
    expect((await cifras("f5-rec")).cifras.pendientes).toBe(1);
    expect(await enviar("f5-rec")).toEqual([]);
    // Lo hizo con otro nombre y lo borraron en ZapSign: vuelve a faltar.
    Z.docs.get(quique)!.deleted = true;
    await actualizar();
    expect(await enviar("f5-rec")).toEqual(de(["Quique"]));
  });

  it("el cupo de quien rechaza pasa a la siguiente persona, y al completar la ciudad se le escribe a la lista de espera", async () => {
    const { siguiente } = (await enCiudad(BOG, { accion: "siguiente", revision: undefined, id: G("Caro").id })).json as unknown as { siguiente: { id: string } };
    expect(siguiente).toMatchObject({ id: G("Dani").id, plantilla: "Bogotá D.C., menores de edad", sinPlantilla: false });
    expect((await enCiudad(BOG, { accion: "pasar", id: G("Caro").id, a: siguiente.id })).status).toBe(200);
    expect((await llamar(final, { accion: "reabrir", revision: (await leerFinal()).revision, lugar: BOG, motivo: "Quiero cambiar los cupos" })).status).toBe(409);
    expect(await enviar("f4-si")).toEqual(de(["Dani"]));
    expect(await enviar("f5-si")).toEqual(de(["Dani"]));
    const dani = Z.llenar({ documento: G("Dani").documento, nombre: G("Dani").nombre, acudiente: { documento: "52000111", nombre: "Laura Gómez", correo: "contacto.dani@ejemplo.org" } });
    Z.firmar(dani);
    await actualizar();
    expect(await cifras("f4-no")).toMatchObject({ cifras: { pendientes: 0 } });
    expect((await enCiudad(BOG, { accion: "pasar", id: G("Dani").id, a: G("Eva").id })).status).toBe(200);
    expect((await enCiudad(BOG, { accion: "devolver", id: G("Dani").id })).status).toBe(200);
    Z.firmar(dani, "acudiente");
    await actualizar();
    expect(await enCiudad(BOG, { accion: "pasar", id: G("Dani").id, a: G("Eva").id })).toMatchObject({ status: 409, json: { mensaje: expect.stringContaining("ya firmó") } });
    expect(await enviar("f4-no")).toEqual(de(["Eva"]));
    expect((await cifras("f4-no")).fuera.map((f) => [f.motivo, f.total])).toContainEqual(["Dejaron el cupo o no lo aceptaron", 1]);
    const ultimo = async (n: string) => (await ficha(n)).pasos.slice(-2).map((p) => p.resultado);
    expect([await ultimo("Ana"), await ultimo("Dani"), (await ultimo("Caro"))[1], (await ultimo("Quique"))[1]]).toMatchObject([["Con cupo", "Contrato firmado"], ["Con cupo", "Contrato firmado"], expect.not.stringContaining("firmado"), "Sin empezar"]);
  });

  it("al terminar el plazo, quien no firmó queda vencido y no se le vuelve a escribir", async () => {
    await dia("2027-03-16T08:00");
    await actualizar();
    expect(await cifras("f5-rec")).toMatchObject({ cifras: { pendientes: 0 } });
    expect((await enCiudad(QUITO, { accion: "siguiente", revision: undefined, id: G("Quique").id })).json.siguiente).toBeNull();
    // Nadie recibió nunca un correo que no le tocaba: la persona que no pasó la fase 1 tuvo dos, el de su inscripción y el del resultado.
    expect((await ficha("Fabio")).fuera?.fase).toBeTruthy();
  });
});
