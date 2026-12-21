// Una copia de seguridad en la carpeta configurada. La corre cada hora la tarea de Windows que crea respaldo:instalar.
// A mano: npm run respaldo:local. Con --tarea, un problema se muestra en una ventana de Windows.
import { spawnSync } from "node:child_process";
import { MongoClient } from "mongodb";
import { copiarEnCarpeta } from "@/modules/respaldo/local";

function mostrar(mensaje: string) {
  console.error(`[respaldo:local] ${mensaje}`);
  process.exitCode = 1;
  if (!process.argv.includes("--tarea") || process.platform !== "win32") return;
  // Se cierra sola a los 10 minutos para no frenar la copia siguiente. El texto viaja por el entorno, no como código.
  spawnSync("powershell.exe", ["-NoProfile", "-Command", "[void](New-Object -ComObject WScript.Shell).Popup($env:MENSAJE, 600, 'Copias convocatoria', 48)"], {
    env: { ...process.env, MENSAJE: `Problema con la copia de seguridad de la convocatoria.\n\n${mensaje}` }, windowsHide: true,
  });
}

async function main() {
  const { RESPALDO_MONGODB_URI: uri, RESPALDO_BASE: base, RESPALDO_CARPETA: carpeta, RESPALDO_CLAVE_PUBLICA: clave } = process.env;
  if (!uri || !base || !carpeta || !clave) throw new Error("Falta configurar las copias: npm run respaldo:instalar");
  const cliente = new MongoClient(uri, { serverSelectionTimeoutMS: 20_000, appName: "convocatoria-respaldo" });
  try {
    await cliente.connect();
    const r = await copiarEnCarpeta(cliente.db(base), carpeta, clave);
    console.log(`Copia lista: ${r.nombre} (${Math.ceil(r.bytes / 1024)} KB)`);
    if (r.sospechosa) mostrar(`La copia se hizo, pero ${r.sospechosa}. Revisa la base.`);
  } finally {
    await cliente.close();
  }
}

main().catch((e) => mostrar(e instanceof Error ? e.message : "Error desconocido"));
