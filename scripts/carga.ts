// Prueba de carga del formulario de Uruguay con personas FALSAS. Uso: npm run carga -- http://localhost:3105 [personas] [segundos]
//
// Solo contra una copia con su propia base: se niega a correr contra el dominio público. Turnstile no deja pasar robots, así
// que el sitio de prueba necesita la clave de prueba de Cloudflare (1x0000000000000000000000000000000AA).
// Mide dos cosas: un recorrido normal repartido en el tiempo y todas las personas enviando en el mismo instante.
import { randomUUID } from "node:crypto";
import { cedulaUy, inscripcionUy } from "../tests/inscripcion-datos";

const [url = "", totalTexto = "1000", segundosTexto = "30"] = process.argv.slice(2);
const TOTAL = Number(totalTexto), SEGUNDOS = Number(segundosTexto);
const PASOS = ["ubicacion", "personales", "estudios", "acceso", "motivacion"];

type Medida = { ms: number; estado: number };
const medidas = new Map<string, Medida[]>();
const guardadas = new Set<string>();

async function pedir(nombre: string, ruta: string, cuerpo: unknown, ip: string): Promise<Record<string, unknown>> {
  const t = performance.now();
  let estado = 0, datos: Record<string, unknown> = {};
  try {
    const r = await fetch(url + ruta, {
      method: "POST", body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60_000),
      headers: { "content-type": "application/json", origin: new URL(url).origin, "x-real-ip": ip, "user-agent": "Mozilla/5.0 (Linux; Android 14) carga" },
    });
    estado = r.status;
    datos = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  } catch { /* estado 0: sin respuesta */ }
  if (!medidas.has(nombre)) medidas.set(nombre, []);
  medidas.get(nombre)!.push({ ms: performance.now() - t, estado });
  return datos;
}

const base = 1_000_000 + Math.floor(Math.random() * 7_000_000);
function persona(i: number) {
  const documento = cedulaUy(base + i);
  // Cuarenta personas por conexión, como en un colegio (el tope es de 60 envíos por conexión cada 15 minutos).
  const ip = `10.${Math.floor(i / 40 / 250) % 250}.${Math.floor(i / 40) % 250}.7`;
  return { documento, ip, sesion: randomUUID(), datos: inscripcionUy({ documento, correo: `carga.${base + i}@example.org`, nombres: "Prueba", apellidos: "De Carga" }) };
}
type Persona = ReturnType<typeof persona>;

async function enviar(p: Persona, nombre: string) {
  const r = await pedir(nombre, "/api/inscripciones", { pais: "uy", datos: p.datos, idempotencia: randomUUID(), sesion: p.sesion, turnstile: "XXXX.DUMMY.TOKEN.XXXX", iniciadoEn: Date.now() - 300_000 }, p.ip);
  if (typeof r.radicado === "string") guardadas.add(r.radicado);
}

async function recorrido(p: Persona) {
  await pedir("abrir (plazo)", "/api/inscripciones/plazo", { pais: "uy", sesion: p.sesion }, p.ip);
  for (const paso of PASOS) {
    for (const evento of ["paso_visto", "paso_completado"]) await pedir("avance", "/api/seguimiento", { pais: "uy", sesion: p.sesion, evento, paso, sede: "paysandu" }, p.ip);
    if (paso === "personales") {
      await pedir("¿ya inscrita?", "/api/inscripciones/ya-inscrita", { pais: "uy", tipoDocumento: "ci", documento: p.documento, fechaNacimiento: p.datos.fechaNacimiento }, p.ip);
      await pedir("borrador", "/api/borradores", { pais: "uy", correo: p.datos.correo, nombres: "Prueba", apellidos: "De Carga", paso, local: p.sesion }, p.ip);
    }
  }
  await enviar(p, "enviar");
}

function informe(titulo: string, desde: number) {
  const seg = (performance.now() - desde) / 1000;
  console.log(`\n${titulo} · ${seg.toFixed(1)} s`);
  for (const [n, m] of medidas) {
    const ms = m.map((x) => x.ms).sort((a, b) => a - b), pc = (q: number) => `${Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * q))]!)} ms`;
    const estados = Object.entries(Object.groupBy(m, (x) => String(x.estado))).map(([e, l]) => `${e}: ${l!.length}`).join(", ");
    console.log(`  ${n.padEnd(16)} ${String(m.length).padStart(6)} · ${(m.length / seg).toFixed(0).padStart(4)}/s · mitad ${pc(0.5)} · 95 % ${pc(0.95)} · máximo ${pc(1)} · ${estados}`);
  }
  medidas.clear();
}

async function main() {
  const host = new URL(url).hostname;
  if (host.endsWith("tocaunavida.org") || host.startsWith("convocatoria-jc.")) throw new Error("Ese es el sitio público: recibe inscripciones reales. Usa una copia con su propia base.");
  const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

  let t = performance.now();
  await Promise.all(Array.from({ length: TOTAL }, async (_, i) => { await espera((i / TOTAL) * SEGUNDOS * 1000); await recorrido(persona(i)); }));
  informe(`${TOTAL} personas llegan repartidas en ${SEGUNDOS} s y hacen todo el recorrido sin pausas`, t);

  t = performance.now();
  await Promise.all(Array.from({ length: TOTAL }, (_, i) => enviar(persona(TOTAL + i), "enviar a la vez")));
  informe(`${TOTAL} personas envían en el mismo instante`, t);
  console.log(`\nInscripciones confirmadas a la persona: ${guardadas.size} de ${TOTAL * 2}`);
}

main().catch((e) => {
  console.error(`[carga] ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
