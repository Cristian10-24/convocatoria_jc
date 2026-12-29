// Quita el segundo paso a un usuario desde la terminal. Uso: npm run admin:quitar-segundo
// Es la salida cuando nadie de Administración puede entrar (celular y códigos perdidos). Pide la base de .env.local.
import { stdin } from "node:process";
import { cerrarDb, hostDb } from "@/shared/db/mongo";
import { buscarParaLogin } from "@/modules/auth/repository";
import { quitarSegundoA } from "@/modules/auth/segundo/service";
import { preguntar } from "./consola";

async function main() {
  if (!stdin.isTTY) throw new Error("Ejecuta este script en una terminal interactiva.");
  console.log(`Quitar el segundo paso en ${hostDb() || "(MONGODB_URI sin definir)"}\n`);
  const u = await buscarParaLogin((await preguntar("Correo o usuario: ")).trim().toLowerCase());
  if (!u) throw new Error("No existe ese usuario.");
  if ((await preguntar(`Escribe QUITAR para confirmar que ${u.nombre} entre solo con su contraseña: `)).trim() !== "QUITAR") throw new Error("No se cambió nada.");
  if (!(await quitarSegundoA(u._id.toHexString(), "script:admin:quitar-segundo"))) throw new Error("Ese usuario no tenía activo el segundo paso.");
  console.log("\nListo: entra con su contraseña y puede activarlo otra vez en «Mi cuenta».");
}

main()
  .catch((e) => {
    console.error(`\n[admin:quitar-segundo] ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  })
  .finally(() => cerrarDb());
