// Restaura una copia en una base VACÍA. Uso (PowerShell):
//   $env:RESTAURAR_URI="<uri>"; $env:RESTAURAR_DB="convocatoria_restaurada"
//   npm run respaldo:restaurar -- <archivo.jcresp> <clave-privada.pem>
// No lee .env.local a propósito: el destino siempre se escribe a mano. Si la base tiene algo, se detiene.
import { createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { stdin } from "node:process";
import { MongoClient } from "mongodb";
import { descifrar } from "@/modules/respaldo/cifrado";
import { restaurar } from "@/modules/respaldo/volcado";
import { preguntar } from "./consola";

async function main() {
  if (!stdin.isTTY) throw new Error("Ejecuta este script en una terminal interactiva.");
  const [archivo, pem] = process.argv.slice(2);
  const { RESTAURAR_URI: uri, RESTAURAR_DB: base } = process.env;
  if (!archivo || !pem || !uri || !base) throw new Error("Faltan datos. Uso: npm run respaldo:restaurar -- <archivo.jcresp> <clave-privada.pem>, con RESTAURAR_URI y RESTAURAR_DB.");

  const passphrase = await preguntar("Contraseña de la clave privada: ", true);
  const datos = descifrar(readFileSync(archivo), createPrivateKey({ key: readFileSync(pem), passphrase }));
  console.log("La copia está completa y sin alterar.");
  const host = uri.replace(/^mongodb(\+srv)?:\/\/([^@]*@)?/, "").split(/[/?]/)[0];
  if ((await preguntar(`Se va a restaurar en ${host}, base "${base}". Escribe el nombre de la base para confirmar: `)) !== base) throw new Error("No coincide. No se hizo nada.");

  const cliente = await new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 }).connect();
  try {
    console.table(await restaurar(datos, cliente.db(base)));
    console.log("Listo. Los índices los crea la app al conectarse a esta base (MONGODB_DB).");
  } finally {
    await cliente.close();
  }
}

main().catch((e) => {
  console.error(`\n[respaldo:restaurar] ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
