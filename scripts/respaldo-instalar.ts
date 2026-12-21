// Deja funcionando las copias desde este equipo: pide los datos, hace la primera copia y crea la tarea de Windows.
// Uso: npm run respaldo:instalar (después de respaldo:claves). Guía: docs/operacion/copias-de-seguridad.md
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stdin } from "node:process";
import { MongoClient } from "mongodb";
import { leerClavePublica } from "@/modules/respaldo/cifrado";
import { copiarEnCarpeta, puedeEscribir } from "@/modules/respaldo/local";
import { preguntar } from "./consola";

const ARCHIVO = ".env.respaldo.local";
const TAREA = "Copias convocatoria";
/** Al pegar una ruta desde el Explorador, Windows la trae entre comillas. */
const ruta = (s: string) => s.trim().replace(/^"(.*)"$/, "$1");
const ps = (s: string) => `'${s.replaceAll("'", "''")}'`;

function crearTarea() {
  const cli = path.resolve("node_modules/tsx/dist/cli.mjs");
  const correr = `Set-Location -LiteralPath ${ps(process.cwd())}; & ${ps(process.execPath)} ${ps(cli)} '--env-file=${ARCHIVO}' '--conditions=react-server' 'scripts/respaldo-local.ts' '--tarea'`;
  // Codificado: la ruta puede llevar tildes, espacios o comillas.
  const codificar = (s: string) => Buffer.from(s, "utf16le").toString("base64");
  const registrar = `$ErrorActionPreference = 'Stop'
$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -WindowStyle Hidden -EncodedCommand ${codificar(correr)}'
$cada = New-ScheduledTaskTrigger -Once -At (Get-Date).AddHours(1) -RepetitionInterval (New-TimeSpan -Hours 1)
$opciones = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName ${ps(TAREA)} -Action $accion -Trigger $cada -Settings $opciones -Force | Out-Null`;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-EncodedCommand", codificar(registrar)], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`La copia funciona, pero Windows no dejó crear la tarea programada:\n${r.stderr || r.error?.message}`);
}

async function main() {
  if (!stdin.isTTY) throw new Error("Ejecuta este script en una terminal interactiva.");
  const archivoClave = ruta(await preguntar("Archivo de la clave pública (respaldo-convocatoria-publica.txt): "));
  if (!existsSync(archivoClave)) throw new Error(`No existe ${archivoClave}. Créalo con: npm run respaldo:claves -- <carpeta>`);
  const clave = readFileSync(archivoClave, "utf8").trim();
  leerClavePublica(clave);
  const carpeta = path.resolve(ruta(await preguntar("Carpeta de Google Drive para las copias: ")));
  if (!existsSync(carpeta)) throw new Error(`No existe la carpeta ${carpeta}`);
  const base = (await preguntar("Nombre de la base [convocatoria_jc]: ")).trim() || "convocatoria_jc";
  const uri = (await preguntar("Cadena de conexión del usuario de solo lectura (no se muestra): ", true)).trim();
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) throw new Error("La cadena debe empezar por mongodb+srv://");
  if ([uri, carpeta, base].some((v) => /['\r\n]/.test(v))) throw new Error("Los datos no pueden llevar comillas simples.");

  const cliente = new MongoClient(uri, { serverSelectionTimeoutMS: 20_000, appName: "convocatoria-respaldo" });
  try {
    await cliente.connect();
    const db = cliente.db(base);
    if (await puedeEscribir(db)) throw new Error("Ese usuario puede modificar la base. Crea en Atlas uno de solo lectura para las copias.");
    const r = await copiarEnCarpeta(db, carpeta, clave);
    console.table(r.conteos);
    console.log(`Primera copia lista: ${path.join(carpeta, r.nombre)}`);
  } finally {
    await cliente.close();
  }
  const valores = { RESPALDO_MONGODB_URI: uri, RESPALDO_BASE: base, RESPALDO_CARPETA: carpeta, RESPALDO_CLAVE_PUBLICA: clave };
  writeFileSync(ARCHIVO, `${Object.entries(valores).map(([k, v]) => `${k}='${v}'`).join("\n")}\n`, { mode: 0o600 });
  if (process.platform !== "win32") return console.log("La tarea programada solo se crea en Windows.");
  crearTarea();
  console.log(`Tarea «${TAREA}» creada: una copia cada hora con el equipo encendido.\nComprueba en drive.google.com que el archivo llegó.`);
}

main().catch((e) => {
  console.error(`\n[respaldo:instalar] ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
