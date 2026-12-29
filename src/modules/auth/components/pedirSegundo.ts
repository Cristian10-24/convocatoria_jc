// Llamada común de las pantallas del segundo paso. Nunca lanza: sin conexión devuelve un error general.
export type RespuestaSegundo = {
  ok?: boolean; error?: string; reintentarEnSeg?: number; destino?: string; mensaje?: string;
  clave?: string; qr?: { lado: number; trazo: string }; codigos?: string[];
};

export async function pedirSegundo(url: string, cuerpo: unknown, metodo: "POST" | "PUT" = "POST"): Promise<RespuestaSegundo> {
  try {
    const res = await fetch(url, { method: metodo, headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), credentials: "same-origin" });
    const r = (await res.json().catch(() => ({}))) as RespuestaSegundo;
    return res.ok ? { ...r, ok: true } : { ...r, ok: false };
  } catch {
    return { ok: false };
  }
}
