// ZapSign por su API, solo para leer: el panel nunca crea, cambia ni borra un documento. Sin ZAPSIGN_TOKEN no se llama a nada.
// OJO: escrito con la documentación de sus paquetes públicos, sin una cuenta real. Falta probarlo (docs/operacion/zapsign.md).
import "server-only";
import { z } from "zod";
import { sumarDias } from "@/shared/config/fases";
import { entorno, esProduccion } from "@/shared/config/env";
import { esDeZapsign } from "./config";
import { FalloFirma, type ServicioFirma } from "./firma";
import { DocumentoCrudo, esRechazado, fecha, interpretar } from "./lectura";

const BASE = { pruebas: "https://sandbox.api.zapsign.com.br/api/v1", produccion: "https://api.zapsign.com.br/api/v1" } as const;
const TIEMPO_MS = 10_000, POR_PAGINA = 25, MAX_ESPERA_S = 10;
const Lista = z.looseObject({
  count: z.number().nullish(), next: z.string().nullish(),
  results: z.array(z.looseObject({ token: z.string().min(1), status: z.string().nullish(), deleted: z.boolean().nullish(), created_at: z.string().nullish() })),
});

async function pedir(ruta: string, otraVez = true): Promise<unknown> {
  const e = entorno();
  let r: Response;
  try {
    r = await fetch(`${BASE[e.ZAPSIGN_ENTORNO]}${ruta}`, { signal: AbortSignal.timeout(TIEMPO_MS), headers: { authorization: `Bearer ${e.ZAPSIGN_TOKEN}` }, cache: "no-store" });
  } catch {
    throw new FalloFirma("sin respuesta");
  }
  // Tiene un límite por minuto y dice cuánto esperar.
  const espera = r.status === 429 ? Number(r.headers.get("retry-after") ?? "2") : NaN;
  if (otraVez && espera >= 0 && espera <= MAX_ESPERA_S) { await new Promise((s) => setTimeout(s, espera * 1000)); return pedir(ruta, false); }
  if (!r.ok) throw new FalloFirma(`respuesta ${r.status}`, r.status === 404 ? "ausente" : "servicio");
  return r.json().catch(() => { throw new FalloFirma("respuesta ilegible", "ilegible"); });
}

export const zapsign: ServicioFirma = {
  impedimento() {
    const e = entorno();
    if (!e.ZAPSIGN_TOKEN) return "Cuando Administración agregue la clave de ZapSign, los estados llegan solos. Mientras tanto puedes ver quién tiene cupo.";
    return esProduccion() && e.ZAPSIGN_ENTORNO !== "produccion" ? "La clave es del ambiente de pruebas de ZapSign: esos contratos no tienen validez." : null;
  },
  async listar(desde, pagina) {
    // Una sola fecha se ignora: van las dos. La final lleva margen por la diferencia de hora.
    const q = new URLSearchParams({ page: String(pagina), created_from: desde.toISOString().slice(0, 10), created_to: sumarDias(new Date().toISOString().slice(0, 10), 1) });
    const r = Lista.safeParse(await pedir(`/docs/?${q}`));
    if (!r.success) throw new FalloFirma("respuesta ilegible");
    const { count, next, results } = r.data;
    return {
      paginas: Math.max(count ? Math.ceil(count / Math.max(POR_PAGINA, results.length)) : 1, next ? pagina + 1 : pagina),
      documentos: results.map((d) => ({ token: d.token, creadoEn: fecha(d.created_at) ?? new Date(), borrado: Boolean(d.deleted), estado: esRechazado(d.status) ? "rechazado" : d.status === "signed" ? "firmado" : "abierto" })),
    };
  },
  async leer(token) {
    const d = DocumentoCrudo.safeParse(await pedir(`/docs/${encodeURIComponent(token)}/`));
    if (!d.success) throw new FalloFirma("respuesta ilegible", "ilegible");
    const { lectura, enlaces } = interpretar(d.data);
    return { lectura, enlaces: { ...(esDeZapsign(enlaces.participante) ? { participante: enlaces.participante } : {}), ...(esDeZapsign(enlaces.acudiente) ? { acudiente: enlaces.acudiente } : {}) } };
  },
};

let actual: ServicioFirma = zapsign;
export const servicioFirma = (): ServicioFirma => actual;
/** Solo para pruebas. */
export function usarServicioFirma(s?: ServicioFirma): void { actual = s ?? zapsign; }
