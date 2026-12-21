// Copia de seguridad hacia una carpeta del equipo (p. ej. una de Google Drive para escritorio). Mismo volcado y mismo
// cifrado que la copia automática, pero solo LEE la base: no usa su registro ni su bloqueo, así basta un usuario de
// solo lectura. El registro queda en la misma carpeta y solo tiene fechas y conteos.
import "server-only";
import { access, appendFile, mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "mongodb";
import { CAIDA_SOSPECHOSA, CARPETA_DIARIAS, CARPETA_FRECUENTES, COL_INSCRIPCIONES, nombreDiaria, nombreFrecuente } from "./config";
import { cifrar, leerClavePublica } from "./cifrado";
import { volcar, type Conteos } from "./volcado";

export const REGISTRO = "registro.jsonl";
/** Las mismas reglas de borrado que el destino en la nube. */
const DIAS = { [CARPETA_FRECUENTES]: 2, [CARPETA_DIARIAS]: 30 } as const;
/** Aunque estén vencidas, siempre quedan estas: un equipo apagado varios días no debe quedarse sin copias. */
const MINIMO = 3;

type Linea = { en: string; nombre: string; bytes: number; conteos: Conteos };
export type CopiaLocal = Linea & { sospechosa?: string };

const existe = (ruta: string) => access(ruta).then(() => true, () => false);

/** Escribe con nombre temporal y renombra: nunca queda (ni se sincroniza) una copia a medias con nombre de buena. */
async function escribir(carpeta: string, nombre: string, contenido: Buffer): Promise<void> {
  const ruta = path.join(carpeta, nombre);
  await mkdir(path.dirname(ruta), { recursive: true });
  await writeFile(`${ruta}.tmp`, contenido);
  if (!(await readFile(`${ruta}.tmp`)).equals(contenido)) throw new Error("La copia escrita no coincide con la original");
  await rename(`${ruta}.tmp`, ruta);
}

async function borrarViejas(carpeta: string, ahora: Date): Promise<void> {
  for (const [sub, dias] of Object.entries(DIAS)) {
    const dir = path.join(carpeta, sub);
    const copias = (await readdir(dir)).filter((n) => /^\d{4}-\d{2}-\d{2}[\dTZ-]*\.jcresp$/.test(n)).sort();
    for (const n of copias.slice(0, -MINIMO)) {
      if (ahora.getTime() - (await stat(path.join(dir, n))).mtimeMs > dias * 86_400_000) await unlink(path.join(dir, n));
    }
  }
}

async function anterior(carpeta: string): Promise<Linea | null> {
  const texto = await readFile(path.join(carpeta, REGISTRO), "utf8").catch(() => "");
  try {
    return JSON.parse(texto.trimEnd().split("\n").pop() || "null") as Linea | null;
  } catch {
    return null;
  }
}

export async function copiarEnCarpeta(db: Db, carpeta: string, clavePublica: string, ahora = new Date()): Promise<CopiaLocal> {
  // Si Drive no está abierto, la carpeta no existe: mejor fallar que crearla en un sitio que nadie sincroniza.
  if (!(await existe(carpeta))) throw new Error(`No existe la carpeta ${carpeta}. ¿Está abierto Google Drive?`);
  const clave = leerClavePublica(clavePublica);
  const antes = (await anterior(carpeta))?.conteos[COL_INSCRIPCIONES] ?? 0;
  const { datos, conteos } = volcar(db);
  const archivo = await cifrar(datos, clave);
  // Sin permiso o con otro nombre de base, Mongo responde "cero colecciones" sin error.
  if (!Object.keys(conteos).length) throw new Error(`La base "${db.databaseName}" está vacía o el usuario no la puede leer`);

  const nombre = nombreFrecuente(ahora);
  await escribir(carpeta, nombre, archivo);
  const diaria = nombreDiaria(ahora);
  if (!(await existe(path.join(carpeta, diaria)))) await escribir(carpeta, diaria, archivo);

  const linea: Linea = { en: ahora.toISOString(), nombre, bytes: archivo.length, conteos };
  await appendFile(path.join(carpeta, REGISTRO), `${JSON.stringify(linea)}\n`);
  const hay = conteos[COL_INSCRIPCIONES] ?? 0;
  // Si hay muchas menos inscripciones no se borra nada: las copias viejas pueden ser las buenas.
  if (hay < antes * (1 - CAIDA_SOSPECHOSA)) return { ...linea, sospechosa: `antes había ${antes} inscripciones y ahora hay ${hay}` };
  await borrarViejas(carpeta, ahora);
  return linea;
}

/** ¿El usuario conectado puede escribir en alguna base? El de las copias debe ser de solo lectura. */
export async function puedeEscribir(db: Db): Promise<boolean> {
  const r = await db.command({ connectionStatus: 1, showPrivileges: true });
  const permisos = (r.authInfo?.authenticatedUserPrivileges ?? []) as { actions: string[] }[];
  return permisos.some((p) => p.actions.some((a) => ["insert", "update", "remove", "dropCollection", "dropDatabase"].includes(a)));
}
