// Copias en una unidad compartida de Google Drive, con una cuenta de servicio de Google (no la de una persona). La cuenta
// solo ve la carpeta que se le comparte. Drive no borra solo lo viejo, así que lo hace `limpiar`: lo manda a la papelera,
// de donde se puede recuperar durante 30 días. Se usa la API por HTTP para no traer la librería completa de Google.
import "server-only";
import { createHash, sign } from "node:crypto";
import { z } from "zod";
import { CARPETA_DIARIAS, CARPETA_FRECUENTES, DIAS_COPIAS, MINIMO_COPIAS, NOMBRE_COPIA } from "./config";
import type { Destino } from "./destino";

const API = "https://www.googleapis.com/drive/v3/files";
const SUBIR = "https://www.googleapis.com/upload/drive/v3/files";
const TOKEN = "https://oauth2.googleapis.com/token";
const CARPETA = "application/vnd.google-apps.folder";

const Cuenta = z.object({ client_email: z.email(), private_key: z.string().includes("PRIVATE KEY") });
type Archivo = { id: string; name: string; createdTime: string };

/** El error lleva solo qué paso falló y el código: las respuestas de Google pueden repetir datos de la petición. */
class ErrorDrive extends Error {
  readonly $metadata: { httpStatusCode: number };
  constructor(paso: string, estado: number) {
    super(`Google Drive: ${paso}`);
    this.name = `Drive ${paso}`;
    this.$metadata = { httpStatusCode: estado };
  }
}

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");

/** `cuentaJson` es el archivo de clave que entrega Google, tal cual. Lanza si no lo es. */
export function destinoDrive(cuentaJson: string, carpetaRaiz: string): Destino {
  let cuenta: z.infer<typeof Cuenta>;
  try {
    cuenta = Cuenta.parse(JSON.parse(cuentaJson));
  } catch {
    // Sin el detalle: el texto trae la clave.
    throw new ErrorDrive("RESPALDO_DRIVE_CUENTA no es válida", 0);
  }
  let permiso: { token: string; vence: number } | undefined;

  async function token(): Promise<string> {
    if (permiso && permiso.vence > Date.now()) return permiso.token;
    const seg = Math.floor(Date.now() / 1000);
    const datos = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: cuenta.client_email, scope: "https://www.googleapis.com/auth/drive", aud: TOKEN, iat: seg, exp: seg + 3600 })}`;
    const assertion = `${datos}.${sign("RSA-SHA256", Buffer.from(datos), cuenta.private_key).toString("base64url")}`;
    const r = await fetch(TOKEN, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new ErrorDrive("permiso", r.status);
    const { access_token } = (await r.json()) as { access_token: string };
    permiso = { token: access_token, vence: Date.now() + 50 * 60_000 };
    return access_token;
  }

  /** Reintenta lo pasajero (límite de uso o caída de Google), dos veces. */
  async function pedir(paso: string, url: string, init: RequestInit = {}, espera = 10_000): Promise<Response> {
    for (let intento = 0; ; intento++) {
      const headers = { ...(init.headers as Record<string, string>), authorization: `Bearer ${await token()}` };
      const r = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(espera) });
      if (r.ok) return r;
      if (intento >= 2 || (r.status !== 429 && r.status < 500)) throw new ErrorDrive(paso, r.status);
      await new Promise((s) => setTimeout(s, 500 * 2 ** intento));
    }
  }

  async function listar(q: string): Promise<Archivo[]> {
    const todos: Archivo[] = [];
    let pagina: string | undefined;
    do {
      const p = new URLSearchParams({ q, fields: "nextPageToken,files(id,name,createdTime)", pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true", ...(pagina ? { pageToken: pagina } : {}) });
      const r = (await (await pedir("lista", `${API}?${p}`)).json()) as { files?: Archivo[]; nextPageToken?: string };
      todos.push(...(r.files ?? []));
      pagina = r.nextPageToken;
    } while (pagina);
    return todos;
  }

  const comillas = (s: string) => `'${s.replace(/[\\']/g, "\\$&")}'`;
  const carpetas = new Map<string, string>();
  async function carpeta(nombre: string): Promise<string> {
    const sabida = carpetas.get(nombre);
    if (sabida) return sabida;
    const [hay] = await listar(`${comillas(carpetaRaiz)} in parents and name = ${comillas(nombre)} and mimeType = '${CARPETA}' and trashed = false`);
    const id = hay?.id ?? ((await (await pedir("carpeta", `${API}?supportsAllDrives=true&fields=id`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: nombre, mimeType: CARPETA, parents: [carpetaRaiz] }),
    })).json()) as { id: string }).id;
    carpetas.set(nombre, id);
    return id;
  }

  return {
    async guardar(nombre, contenido) {
      const [dir, archivo] = nombre.split("/") as [string, string];
      const inicio = await pedir("inicio", `${SUBIR}?uploadType=resumable&supportsAllDrives=true&fields=id,md5Checksum`, {
        method: "POST", headers: { "content-type": "application/json", "x-upload-content-type": "application/octet-stream", "x-upload-content-length": String(contenido.length) },
        body: JSON.stringify({ name: archivo, parents: [await carpeta(dir)] }),
      });
      const destino = inicio.headers.get("location");
      if (!destino) throw new ErrorDrive("inicio", inicio.status);
      const r = await pedir("subida", destino, { method: "PUT", body: new Uint8Array(contenido) }, 40_000);
      const { md5Checksum } = (await r.json()) as { md5Checksum?: string };
      if (md5Checksum !== createHash("md5").update(contenido).digest("hex")) throw new ErrorDrive("comprobación", r.status);
    },
    async limpiar(ahora) {
      for (const dir of [CARPETA_FRECUENTES, CARPETA_DIARIAS] as const) {
        const copias = (await listar(`${comillas(await carpeta(dir))} in parents and trashed = false`)).filter((a) => NOMBRE_COPIA.test(a.name)).sort((a, b) => a.createdTime.localeCompare(b.createdTime));
        const vencidas = copias.slice(0, -MINIMO_COPIAS).filter((a) => ahora.getTime() - Date.parse(a.createdTime) > DIAS_COPIAS[dir] * 86_400_000);
        // Unas pocas por vez: lo que falte sale en la siguiente copia.
        for (const a of vencidas.slice(0, 20)) await pedir("limpieza", `${API}/${encodeURIComponent(a.id)}?supportsAllDrives=true&fields=id`, { method: "PATCH", headers: { "content-type": "application/json" }, body: '{"trashed":true}' });
      }
    },
  };
}
