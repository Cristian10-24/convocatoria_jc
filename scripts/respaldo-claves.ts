// Crea el par de claves de las copias de seguridad. Uso: npm run respaldo:claves -- <carpeta fuera del proyecto>
// La PÚBLICA va en Vercel (RESPALDO_CLAVE_PUBLICA). La PRIVADA, protegida con contraseña, la guardan dos personas fuera
// del sistema: sin ella o sin su contraseña, ninguna copia se puede abrir.
import { generateKeyPairSync } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stdin } from "node:process";
import { preguntar } from "./consola";

const MIN = 16;

async function main() {
  if (!stdin.isTTY) throw new Error("Ejecuta este script en una terminal interactiva.");
  const carpeta = process.argv[2];
  if (!carpeta) throw new Error("Indica la carpeta donde guardar la clave privada, p. ej.: npm run respaldo:claves -- D:\\claves");
  const destino = path.resolve(carpeta);
  // Dentro del repositorio podría terminar en un commit.
  if (!path.relative(process.cwd(), destino).startsWith("..") && !path.isAbsolute(path.relative(process.cwd(), destino))) throw new Error("Elige una carpeta fuera del proyecto.");
  if (!existsSync(destino)) throw new Error(`No existe la carpeta ${destino}`);
  const archivo = path.join(destino, "respaldo-convocatoria-privada.pem");
  if (existsSync(archivo)) throw new Error(`Ya existe ${archivo}. No se reemplaza: las copias anteriores dependen de esa clave.`);

  const clave = await preguntar(`Contraseña para la clave privada (mínimo ${MIN} caracteres): `, true);
  if (clave.length < MIN) throw new Error(`La contraseña debe tener al menos ${MIN} caracteres.`);
  if (clave !== (await preguntar("Repite la contraseña: ", true))) throw new Error("Las contraseñas no coinciden.");

  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 4096,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase: clave },
  });
  writeFileSync(archivo, privateKey, { mode: 0o600, flag: "wx" });
  const publica = path.join(destino, "respaldo-convocatoria-publica.txt");
  writeFileSync(publica, publicKey.toString("base64"));
  console.log(`\nClave privada: ${archivo}\nGuárdala con su contraseña en dos lugares distintos. No la subas a Vercel, a git ni a Drive.\n`);
  console.log(`Clave pública: ${publica}\nLa pide npm run respaldo:instalar. No es secreta.\n`);
  console.log(`RESPALDO_CLAVE_PUBLICA (esta sí va en Vercel):\n${publicKey.toString("base64")}`);
}

main().catch((e) => {
  console.error(`\n[respaldo:claves] ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
