// ZapSign de mentira, a la altura de la red: responde el JSON que describen sus paquetes públicos. Así se prueba también cómo se
// lee, no solo qué se hace con lo leído. Falta compararlo con un documento de la cuenta real (docs/operacion/zapsign.md).
import { vi } from "vitest";

type Firmante = { name: string; email: string; status: string; signed_at: string | null; sign_url: string };
export type Crudo = { token: string; status: string; name: string; created_at: string; last_update_at: string; deleted: boolean; rejected_reason?: string; answers: { variable: string; value: string }[]; signers: Firmante[] };
const POR_PAGINA = 25;

export function zapsignSimulado() {
  const docs = new Map<string, Crudo>(), estado = { caido: false, lento: 0, pedidos: [] as string[], raro: new Set<string>() };
  let n = 0;
  const responder = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const u = new URL(String(url)), json = (x: unknown, status = 200, headers = {}) => new Response(JSON.stringify(x), { status, headers });
    if (!u.hostname.endsWith("api.zapsign.com.br")) throw new Error(`Una prueba quiso salir a ${u.hostname}`);
    if (init?.method && init.method !== "GET") throw new Error("El panel solo lee de ZapSign");
    estado.pedidos.push(u.pathname + u.search);
    if (estado.caido) throw new TypeError("fetch failed");
    if (estado.lento > 0) { estado.lento--; return json({}, 429, { "retry-after": "0" }); }
    if (new Headers(init?.headers).get("authorization") !== "Bearer clave-de-mentira") return json({ detail: "x" }, 403);
    const token = /\/docs\/([^/]+)\/$/.exec(u.pathname)?.[1];
    if (token) { const d = docs.get(token); return estado.raro.has(token) ? json({ otra: "cosa" }) : d ? json(d) : json({ detail: "No encontrado" }, 404); }
    const p = Number(u.searchParams.get("page")), l = [...docs.values()], van = l.slice((p - 1) * POR_PAGINA, p * POR_PAGINA);
    return json({ count: l.length, next: p * POR_PAGINA < l.length ? "x" : null, previous: null, results: van.map(({ token: t, status, name, created_at, last_update_at, deleted }) => ({ open_id: 1, token: t, status, name, created_at, last_update_at, deleted })) });
  };
  const ahora = () => new Date().toISOString(), firmante = (token: string, k: number, name: string, email = ""): Firmante => ({ name, email, status: "new", signed_at: null, sign_url: `https://app.zapsign.com.br/verificar/${token}-${k}` });
  return {
    docs, estado,
    instalar: () => vi.stubGlobal("fetch", vi.fn(responder)),
    /** Alguien abre el enlace de la plantilla y llena sus datos. Con `acudiente`, es la de menores. */
    llenar(x: { documento: string; nombre: string; ciudad?: string; acudiente?: { documento: string; nombre: string; ciudad?: string; correo: string } }): string {
      const token = `doc-${++n}`, a = x.acudiente, respuesta = (variable: string, value: string) => ({ variable, value });
      docs.set(token, {
        token, status: "pending", name: "Contrato", created_at: ahora(), last_update_at: ahora(), deleted: false,
        answers: [respuesta("{{NÚMERO DE DOCUMENTO}}", x.documento), respuesta("{{NOMBRE COMPLETO}}", x.nombre), respuesta("{{CIUDAD}}", x.ciudad ?? "Bogotá"),
          ...(a ? [respuesta("{{DOCUMENTO ACUDIENTE}}", a.documento), respuesta("{{NOMBRE COMPLETO ACUDIENTE}}", a.nombre), respuesta("{{CIUDAD ACUDIENTE}}", a.ciudad ?? "Bogotá"), respuesta("{{CORREO ACUDIENTE}}", a.correo)] : [])],
        signers: [firmante(token, 1, x.nombre), ...(a ? [firmante(token, 2, a.nombre, a.correo)] : [])],
      });
      return token;
    },
    firmar(token: string, cual: "participante" | "acudiente" = "participante"): void {
      const d = docs.get(token)!, s = d.signers[cual === "acudiente" ? 1 : 0]!;
      Object.assign(s, { status: "signed", signed_at: ahora() });
      Object.assign(d, { last_update_at: ahora(), ...(d.signers.every((y) => y.status === "signed") ? { status: "signed" } : {}) });
    },
    rechazar(token: string, rejected_reason: string): void { Object.assign(docs.get(token)!, { status: "refused", rejected_reason, last_update_at: ahora() }); },
  };
}
