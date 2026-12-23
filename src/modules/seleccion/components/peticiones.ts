// Mensajes de error y descarga de archivos en las pantallas de selección.
export function textoError(status: number): string {
  if (status === 401) return "Tu sesión terminó. Vuelve a entrar.";
  if (status === 403) return "Tu usuario no tiene permiso para hacer esto.";
  if (status === 409) return "Algo cambió mientras tanto y no hicimos nada. Recarga la página para ver cómo está.";
  if (status === 413) return "El archivo pesa más de 4 MB.";
  if (status === 503) return "El servidor no tiene bien configurada la clave que protege los accesos (ACCESOS_CLAVE).";
  return "No pudimos completar la acción. Revisa tu conexión e inténtalo otra vez.";
}

export function guardarArchivo(contenido: Blob, nombre: string): void {
  const url = URL.createObjectURL(contenido);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Envía un cambio. Devuelve el mensaje de error para mostrar, o null si se guardó. */
export async function enviarJson(url: string, method: "POST" | "PUT", cuerpo: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), credentials: "same-origin" });
    if (res.ok) return null;
    const { mensaje } = (await res.json().catch(() => ({}))) as { mensaje?: string };
    return mensaje ?? textoError(res.status);
  } catch {
    return textoError(0);
  }
}

/** Descarga un archivo del servidor. Devuelve el mensaje de error para mostrar, o null si bajó. */
export async function bajarArchivo(url: string, nombre: string): Promise<string | null> {
  try {
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) return textoError(res.status);
    guardarArchivo(await res.blob(), /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? nombre);
    return null;
  } catch {
    return textoError(0);
  }
}
