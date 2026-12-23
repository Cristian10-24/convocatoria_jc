/** Envía un cambio de la ficha. Devuelve el mensaje de error para mostrar, o null si salió bien. */
export async function enviar(url: string, cuerpo: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), credentials: "same-origin" });
    if (res.ok) return null;
    const { mensaje } = (await res.json().catch(() => ({}))) as { mensaje?: string };
    return mensaje ?? (res.status === 401 ? "Tu sesión terminó. Vuelve a entrar." : "No pudimos completar la acción. Inténtalo otra vez en unos minutos.");
  } catch {
    return "No pudimos completar la acción. Revisa tu conexión e inténtalo otra vez.";
  }
}
