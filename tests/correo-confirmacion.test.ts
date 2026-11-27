// Correo de confirmación de la inscripción con SES simulado: la inscripción no depende del correo, un solo correo
// por destinatario aunque se reintente, vos/tú, menor con adulto responsable (envío aparte) y sin variables SES_*.
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { reiniciarEntorno } from "@/shared/config/env";
import { cerrarDb, getDb } from "@/shared/db/mongo";
import { esperarSegundoPlano } from "@/shared/http/segundoPlano";
import { CORREO_DESACTIVADO, notificador, usarNotificador, type Correo, type Notificador, type ResultadoEnvio } from "@/shared/notificaciones/notificador";
import { POST } from "@/app/api/inscripciones/route";
import { correoConfirmacion } from "@/modules/inscripcion/config/correo";
import { COL_CORREOS } from "@/modules/inscripcion/correo/repository";
import { confirmarInscripcion, contarCorreosSinEnviar, MAX_INTENTOS, reenviarConfirmacion, usarEspera } from "@/modules/inscripcion/correo/service";
import { ACUDIENTE, cedulaUy, haceAnios, inscripcionUy } from "./inscripcion-datos";

let mongo: MongoMemoryServer;
const env = process.env as Record<string, string | undefined>;
let ip = 1;
let cedula = 4_100_000;
const SES = ["SES_REGION", "SES_ACCESS_KEY_ID", "SES_SECRET_ACCESS_KEY", "CORREO_REMITENTE", "CORREO_RESPONDER_A"];

/** SES simulado: guarda lo enviado; `fallar` decide si cada llamada falla. */
function sesSimulado(fallar: (n: number) => boolean = () => false) {
  const enviados: Correo[] = [];
  let llamadas = 0;
  const n: Notificador = {
    activo: true,
    async enviar(c): Promise<ResultadoEnvio> {
      llamadas++;
      if (fallar(llamadas)) return { ok: false, error: "TooManyRequestsException (429): Maximum sending rate exceeded." };
      enviados.push(c);
      return { ok: true, messageId: `msg-${llamadas}` };
    },
  };
  usarNotificador(n);
  return { enviados, llamadas: () => llamadas };
}

async function inscribir(datos: Record<string, unknown>, idempotencia = randomUUID()) {
  const req = new Request("http://localhost/api/inscripciones", {
    method: "POST",
    body: JSON.stringify({ pais: "uy", datos, sitio_web: "", iniciadoEn: Date.now() - 60_000, idempotencia, origen: {} }),
    headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", "user-agent": "vitest", "x-real-ip": `10.77.0.${ip++ % 250}` },
  });
  const res = await POST(req);
  const cuerpo = (await res.json()) as { radicado?: string };
  return { status: res.status, radicado: cuerpo.radicado };
}

const persona = (extra: Record<string, unknown> = {}) => inscripcionUy({ documento: cedulaUy(cedula++), ...extra });
const registros = async (radicado?: string) => (await getDb()).collection(COL_CORREOS).find({ radicado }).sort({ tipo: 1 }).toArray();
const idDe = async (radicado?: string) => (await (await getDb()).collection("insc_inscripciones").findOne({ radicado }))!._id as ObjectId;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "pruebas_correo", CONVOCATORIA_ID: "jc-2027", NODE_ENV: "test", RATE_LIMIT_INSCRIPCION: "60" });
  env.CONVOCATORIA_CONFIG = JSON.stringify({ uy: { estado: "abierta" } });
  delete env.TURNSTILE_SECRET_KEY;
  for (const k of SES) delete env[k];
  reiniciarEntorno();
  usarEspera(async () => {});
});

afterEach(async () => {
  await esperarSegundoPlano();
  usarNotificador(undefined);
});

afterAll(async () => {
  usarEspera(undefined);
  await cerrarDb();
  await mongo?.stop();
});

beforeEach(() => reiniciarEntorno());

describe("envío al inscribirse", () => {
  it("la inscripción sale bien aunque SES falle siempre; el correo queda fallido tras 3 intentos", async () => {
    const ses = sesSimulado(() => true);
    const r = await inscribir(persona());
    expect(r.status).toBe(201);
    await esperarSegundoPlano();
    const [reg] = await registros(r.radicado);
    expect(reg).toMatchObject({ tipo: "confirmacion", estado: "fallido", intentos: MAX_INTENTOS, destinatario: "maria.perez@gmail.com" });
    expect(reg!.ultimoError).toContain("TooManyRequests");
    expect(ses.llamadas()).toBe(MAX_INTENTOS);
    // El tablero lo cuenta.
    expect((await contarCorreosSinEnviar("jc-2027", ["uy"])).fallidos).toBeGreaterThanOrEqual(1);
  });

  it("si SES falla y después responde, se envía en el reintento", async () => {
    const ses = sesSimulado((n) => n === 1);
    const r = await inscribir(persona());
    await esperarSegundoPlano();
    const [reg] = await registros(r.radicado);
    expect(reg).toMatchObject({ estado: "enviado", intentos: 2, messageId: "msg-2" });
    expect(reg!.ultimoError).toBeUndefined();
    expect(ses.enviados).toHaveLength(1);
  });

  it("si SES lanza una excepción inesperada, la inscripción igual responde 201", async () => {
    usarNotificador({ activo: true, enviar: async () => { throw new Error("se cayó"); } });
    const r = await inscribir(persona());
    expect(r.status).toBe(201);
  });

  it("es idempotente: reintentar la inscripción o la confirmación no duplica el correo", async () => {
    const ses = sesSimulado();
    const datos = persona();
    const idem = randomUUID();
    const a = await inscribir(datos, idem);
    const b = await inscribir(datos, idem);
    expect([a.status, b.status]).toEqual([201, 200]);
    await esperarSegundoPlano();
    const id = await idDe(a.radicado);
    await Promise.all([confirmarInscripcion(id), confirmarInscripcion(id), confirmarInscripcion(id)]);
    expect(ses.enviados).toHaveLength(1);
    expect(await registros(a.radicado)).toHaveLength(1);
  });

  it("Uruguay: voseo y «preinscripción» en el asunto, con nombre, país y número", async () => {
    const ses = sesSimulado();
    const r = await inscribir(persona());
    await esperarSegundoPlano();
    const c = ses.enviados[0]!;
    expect(c.asunto).toBe("Recibimos tu preinscripción · Jóvenes creaTIvos");
    expect(c.texto).toContain("¡Hola, María José!");
    expect(c.texto).toContain("Uruguay");
    expect(c.texto).toContain(r.radicado!);
    expect(c.texto).toContain("Guardá este número");
    expect(c.html).toContain("Guardá este número");
    expect(c.html).toContain("jovenescreativos@tocaunavida.org");
  });

  it("sin datos sensibles: ni documento, ni dirección, ni teléfono", async () => {
    const ses = sesSimulado();
    const datos = persona();
    await inscribir(datos);
    await esperarSegundoPlano();
    const todo = JSON.stringify(ses.enviados[0]);
    for (const dato of [String(datos.documento), "Artigas", "091 234 567", "91234567", "Pérez", "Liceo"]) expect(todo).not.toContain(dato);
  });

  it("menor con adulto responsable: dos envíos separados, el del adulto sin datos del menor salvo el nombre", async () => {
    const ses = sesSimulado();
    const datos = persona({ fechaNacimiento: haceAnios(15), ...ACUDIENTE });
    const r = await inscribir(datos);
    expect(r.status).toBe(201);
    await esperarSegundoPlano();
    expect(ses.enviados.map((c) => c.para).sort()).toEqual(["laura.gomez@hotmail.com", "maria.perez@gmail.com"]);
    const adulto = ses.enviados.find((c) => c.para === "laura.gomez@hotmail.com")!;
    expect(adulto.asunto).toBe("Recibimos la preinscripción de María José · Jóvenes creaTIvos");
    expect(adulto.texto).toContain("¡Hola, Laura!");
    const todo = JSON.stringify(adulto);
    for (const dato of [String(datos.documento), "Artigas", "maria.perez@gmail.com", "Pérez", "098 111 222"]) expect(todo).not.toContain(dato);
    expect((await registros(r.radicado)).map((x) => x.tipo)).toEqual(["confirmacion", "confirmacion_adulto"]);
  });

  it("reenviar desde el panel vuelve a enviar aunque ya se hubiera enviado", async () => {
    const ses = sesSimulado();
    const r = await inscribir(persona());
    await esperarSegundoPlano();
    const res = await reenviarConfirmacion(await idDe(r.radicado));
    expect(res.map((x) => x.estado)).toEqual(["enviado"]);
    expect(ses.enviados).toHaveLength(2);
    expect((await registros(r.radicado))[0]).toMatchObject({ reenvios: 1 });
  });
});

describe("sin variables SES_*", () => {
  it("no envía nada, no falla nada y el registro queda pendiente", async () => {
    expect(notificador().activo).toBe(false);
    expect(await notificador().enviar({ para: "x@y.com", asunto: "a", texto: "b", html: "c" })).toMatchObject({ ok: false, desactivado: true });
    const r = await inscribir(persona());
    expect(r.status).toBe(201);
    await esperarSegundoPlano();
    const [reg] = await registros(r.radicado);
    expect(reg).toMatchObject({ estado: "pendiente", intentos: 0, ultimoError: CORREO_DESACTIVADO });
  });

  it("con las variables, el notificador queda activo (sin llamar a AWS)", () => {
    Object.assign(env, { SES_REGION: "us-east-1", SES_ACCESS_KEY_ID: "AKIAPRUEBA", SES_SECRET_ACCESS_KEY: "secreto-de-prueba", CORREO_REMITENTE: "Prueba <prueba@ejemplo.org>" });
    reiniciarEntorno();
    try {
      expect(notificador().activo).toBe(true);
    } finally {
      for (const k of SES) delete env[k];
      reiniciarEntorno();
    }
  });
});

describe("plantilla", () => {
  const base = { para: "a@b.com", etapa: "inscripciones" as const, paisSlug: "col" as const, pais: "Colombia", anio: "2027", radicado: "JC27-COL-ABCDEFGH", nombre: "Ana" };

  it("tú para los demás países, con «inscripción»", () => {
    const c = correoConfirmacion({ ...base, destinatario: "persona", trato: "tu" });
    expect(c.asunto).toBe("Recibimos tu inscripción · Jóvenes creaTIvos");
    expect(c.texto).toContain("Guarda este número: para cualquier consulta puedes usarlo");
    expect(c.texto).not.toMatch(/Guardá|podés|escribinos/);
    expect(c.html).toContain("Si tienes alguna inquietud, por favor haz uso de nuestros canales de información.");
    expect(c.html).toContain("Conoce el programa");
  });

  const uy = { ...base, etapa: "preinscripciones" as const, paisSlug: "uy" as const, pais: "Uruguay", trato: "vos" as const };
  const pasosDe = (texto: string) => texto.split("\n").filter((l) => /^\d\. /.test(l));

  it("próximos pasos de Uruguay (vos): segunda fase con fecha, «cumplás» y «te vamos a contactar»", () => {
    const c = correoConfirmacion({ ...uy, destinatario: "persona" });
    expect(pasosDe(c.texto)).toEqual([
      "1. Revisamos tu preinscripción y validamos que cumplás los requisitos.",
      "2. A mediados de febrero de 2027 inicia la segunda fase: en ese momento te vamos a contactar por WhatsApp o correo para indicarte cuál es el siguiente paso.",
      "3. El programa inicia en marzo de 2027.",
    ]);
    expect(c.html).toContain("A mediados de febrero de 2027 inicia la segunda fase");
    expect(c.html).toContain("validamos que cumplás los requisitos");
  });

  it("próximos pasos de un país sin fecha de segunda fase (tú): «cumplas» y «te contactaremos», sin fecha", () => {
    const c = correoConfirmacion({ ...base, destinatario: "persona", trato: "tu" });
    expect(pasosDe(c.texto)).toEqual([
      "1. Revisamos tu inscripción y validamos que cumplas los requisitos.",
      "2. Te contactaremos por WhatsApp o correo para indicarte cuál es el siguiente paso.",
      "3. El programa inicia en marzo de 2027.",
    ]);
    expect(c.texto).not.toContain("segunda fase");
    expect(c.html).not.toContain("segunda fase");
  });

  it("próximos pasos del adulto responsable: con fecha en Uruguay y sin fecha en los demás", () => {
    const conFecha = correoConfirmacion({ ...uy, destinatario: "adulto", adulto: "Laura" });
    expect(pasosDe(conFecha.texto)[1]).toBe(
      "2. A mediados de febrero de 2027 inicia la segunda fase: en ese momento vamos a contactar a Ana por WhatsApp o correo para indicarle el siguiente paso.",
    );
    expect(pasosDe(conFecha.texto)[0]).toBe("1. Revisamos la preinscripción y validamos los requisitos.");
    expect(pasosDe(conFecha.texto)[2]).toBe("3. El programa inicia en marzo de 2027.");
    const sinFecha = correoConfirmacion({ ...base, destinatario: "adulto", trato: "tu", adulto: "Laura" });
    expect(pasosDe(sinFecha.texto)[1]).toBe("2. Contactaremos a Ana por WhatsApp o correo para indicarle el siguiente paso.");
    expect(sinFecha.html).toContain("Contactaremos a Ana por WhatsApp o correo para indicarle el siguiente paso.");
  });

  it("escapa el HTML de los datos", () => {
    const c = correoConfirmacion({ ...base, nombre: "<b>Ana</b>", destinatario: "persona", trato: "tu" });
    expect(c.html).not.toContain("<b>Ana</b>");
    expect(c.html).toContain("&#60;b&#62;Ana&#60;/b&#62;");
  });
});
