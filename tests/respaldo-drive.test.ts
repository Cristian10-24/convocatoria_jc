// Copias en Google Drive contra un Google simulado: firma, carpetas, comprobación, limpieza y errores sin secretos.
import { createHash, generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { destinoDrive } from "@/modules/respaldo/drive";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const CUENTA = JSON.stringify({ type: "service_account", client_email: "copias@proyecto.iam.gserviceaccount.com", private_key: PEM });
const DIA = 86_400_000, AHORA = new Date("2027-02-10T12:00:00Z");

type F = { id: string; name: string; padre: string; mimeType?: string; createdTime: string; trashed?: boolean; datos?: Buffer };
let archivos: F[], pedidos: { metodo: string; url: string }[], fallos: Record<string, number[]>, corromper: boolean, n: number;

async function google(entrada: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(entrada), metodo = init.method ?? "GET";
  pedidos.push({ metodo, url: url.href });
  const paso = url.hostname === "oauth2.googleapis.com" ? "token" : url.pathname.startsWith("/upload") ? "inicio" : url.pathname === "/sesion" ? "subida" : metodo === "PATCH" ? "limpieza" : metodo === "POST" ? "carpeta" : "lista";
  const estado = fallos[paso]?.shift();
  if (estado) return new Response(`detalle con ${PEM}`, { status: estado });
  if (paso === "token") {
    const [h, c, f] = (init.body as URLSearchParams).get("assertion")!.split(".") as [string, string, string];
    expect(verify("RSA-SHA256", Buffer.from(`${h}.${c}`), publicKey, Buffer.from(f, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toMatchObject({ iss: "copias@proyecto.iam.gserviceaccount.com", aud: "https://oauth2.googleapis.com/token" });
    return Response.json({ access_token: "permiso-1", expires_in: 3600 });
  }
  expect((init.headers as Record<string, string>).authorization).toBe("Bearer permiso-1");
  if (paso === "subida") {
    const a = archivos.find((x) => x.id === url.searchParams.get("id"))!;
    a.datos = Buffer.from(init.body as Uint8Array);
    return Response.json({ id: a.id, md5Checksum: createHash("md5").update(corromper ? "otra cosa" : a.datos).digest("hex") });
  }
  // Sin esto, Google responde como si la unidad compartida no existiera.
  expect(url.searchParams.get("supportsAllDrives")).toBe("true");
  if (paso === "lista") {
    const q = url.searchParams.get("q")!, padre = /^'([^']+)' in parents/.exec(q)![1], nombre = /name = '([^']+)'/.exec(q)?.[1];
    return Response.json({ files: archivos.filter((a) => a.padre === padre && !a.trashed && (!nombre || a.name === nombre)).map(({ id, name, createdTime }) => ({ id, name, createdTime })) });
  }
  if (paso === "limpieza") {
    archivos.find((a) => url.pathname.endsWith(`/${a.id}`))!.trashed = true;
    return Response.json({});
  }
  const d = JSON.parse(init.body as string) as { name: string; parents: string[]; mimeType?: string };
  const a: F = { id: `id${n++}`, name: d.name, padre: d.parents[0]!, mimeType: d.mimeType, createdTime: AHORA.toISOString() };
  archivos.push(a);
  return paso === "inicio" ? new Response(null, { headers: { location: `https://www.googleapis.com/sesion?id=${a.id}` } }) : Response.json({ id: a.id });
}

beforeEach(() => {
  archivos = []; pedidos = []; fallos = {}; corromper = false; n = 1;
  vi.stubGlobal("fetch", google);
});
afterEach(() => vi.unstubAllGlobals());

describe("copias en Google Drive", () => {
  it("crea las carpetas una vez, sube el archivo tal cual y pide un solo permiso", async () => {
    const d = destinoDrive(CUENTA, "raiz"), contenido = Buffer.from([0, 1, 2, 255, 254]);
    await d.guardar("frecuentes/2027-02-10T12-00-00-000Z.jcresp", contenido);
    await d.guardar("frecuentes/2027-02-10T12-30-00-000Z.jcresp", contenido);
    await destinoDrive(CUENTA, "raiz").guardar("diarias/2027-02-10.jcresp", contenido);
    expect(archivos.filter((a) => a.mimeType).map((a) => a.name)).toEqual(["frecuentes", "diarias"]);
    const f = archivos.find((a) => a.name.startsWith("2027-02-10T12-00"))!;
    expect(f.datos).toEqual(contenido);
    expect(f.padre).toBe(archivos[0]!.id);
    expect(pedidos.filter((p) => p.url.includes("oauth2"))).toHaveLength(2);
  });

  it("retira las vencidas, conserva siempre tres y no toca otros archivos", async () => {
    const copia = (padre: string, dias: number, name = `${new Date(AHORA.getTime() - dias * DIA).toISOString().replace(/[:.]/g, "-")}.jcresp`): F => ({ id: `c${n++}`, name, padre, createdTime: new Date(AHORA.getTime() - dias * DIA).toISOString() });
    archivos = [{ id: "F", name: "frecuentes", padre: "raiz", createdTime: "" }, { id: "D", name: "diarias", padre: "raiz", createdTime: "" },
      copia("F", 5), copia("F", 3), copia("F", 1), copia("F", 0.5), copia("F", 0.1), copia("F", 90, "leeme.txt"), copia("D", 90), copia("D", 80), copia("D", 70)];
    await destinoDrive(CUENTA, "raiz").limpiar!(AHORA);
    expect(archivos.filter((a) => a.trashed).map((a) => Math.round((AHORA.getTime() - Date.parse(a.createdTime)) / DIA))).toEqual([5, 3]);
  });

  it("reintenta una caída pasajera, y un permiso negado falla sin mostrar la clave", async () => {
    fallos = { lista: [503], inicio: [429] };
    await destinoDrive(CUENTA, "raiz").guardar("diarias/2027-02-10.jcresp", Buffer.from("x"));
    expect(archivos.at(-1)!.datos?.toString()).toBe("x");
    fallos = { carpeta: [403] };
    archivos = [];
    const e = await destinoDrive(CUENTA, "raiz").guardar("diarias/2027-02-10.jcresp", Buffer.from("x")).catch((x: Error) => x) as Error;
    expect(e).toMatchObject({ name: "Drive carpeta", $metadata: { httpStatusCode: 403 } });
    expect(e.message).not.toContain("PRIVATE");
  });

  it("si lo que quedó en Drive no coincide, la copia falla", async () => {
    corromper = true;
    await expect(destinoDrive(CUENTA, "raiz").guardar("diarias/2027-02-10.jcresp", Buffer.from("x"))).rejects.toThrow("comprobación");
  });

  it("una cuenta mal pegada se rechaza sin repetirla", () => {
    for (const mala of ["{", "{}", PEM]) {
      let m = "";
      try { destinoDrive(mala, "raiz"); } catch (e) { m = (e as Error).message; }
      expect(m).toContain("no es válida");
      expect(m).not.toContain("PRIVATE KEY");
    }
  });
});
