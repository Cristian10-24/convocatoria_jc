// Entiende un documento de ZapSign: quién es el participante, quién su acudiente y quién ya firmó. Función pura.
// Las plantillas piden al participante número de documento, nombre completo y ciudad; al acudiente, lo mismo y su correo
// (Fundación, 29 dic. 2026). OJO: los nombres exactos de los campos no se han visto con la cuenta real: por eso se reconocen
// por palabras, y no por un nombre fijo. Si algo no coincide, se cambia solo aquí.
import { z } from "zod";
import { plano } from "./texto";
import type { Enlaces, Firmante, Lectura } from "./firma";

const texto = z.string().nullish(), valor = z.union([z.string(), z.number()]).nullish();
const FirmanteCrudo = z.looseObject({ name: texto, email: texto, status: texto, signed_at: texto, sign_url: texto });
export const DocumentoCrudo = z.looseObject({
  token: z.string().min(1), status: texto, created_at: texto, last_update_at: texto, rejected_reason: texto,
  answers: z.array(z.looseObject({ variable: texto, value: valor })).nullish(), signers: z.array(FirmanteCrudo).nullish(),
});
export type DocumentoCrudo = z.infer<typeof DocumentoCrudo>;

export const fecha = (t: string | null | undefined): Date | undefined => { const n = t ? Date.parse(t) : NaN; return Number.isNaN(n) ? undefined : new Date(n); };
export const esRechazado = (t: string | null | undefined): boolean => /^(refused|recusado|rejected)$/i.test(t ?? "");
const esFirmado = (t: string | null | undefined): boolean => /^(signed|assinado)$/i.test(t ?? "");

const DE_ACUDIENTE = /acudiente|tutor|representante|responsable|apoderado|padre|madre|firmante ?2/;
const CAMPO = { correo: /correo|e ?mail/, documento: /documento|cedula|identidad|identificacion|dni|pasaporte/, ciudad: /ciudad|municipio/, nombre: /nombre/ } as const;
/** «Tipo de documento» o «Ciudad de expedición del documento» no son el número, ni la ciudad donde participa. */
const NO_ES = /\b(tipo|expedicion|expedida|expedido|lugar|fecha)\b/;
type Dato = keyof typeof CAMPO;
function queEs(v: string): Dato | null {
  if (NO_ES.test(v)) return null;
  return (Object.keys(CAMPO) as Dato[]).find((k) => CAMPO[k].test(v)) ?? null;
}

type Datos = Record<Dato, string>;
/** Separa lo del participante y lo del acudiente. Sin una palabra que lo diga, la segunda vez que se pide un dato es del acudiente. */
function separar(respuestas: NonNullable<DocumentoCrudo["answers"]>): { par: Datos; acu: Datos } {
  const nada = (): Datos => ({ correo: "", documento: "", ciudad: "", nombre: "" }), par = nada(), acu = nada(), vistos = new Set<Dato>();
  for (const r of respuestas) {
    const v = plano(r.variable ?? "").replace(/[^a-z0-9]+/g, " ").trim(), k = queEs(v), x = String(r.value ?? "").trim().slice(0, 200);
    if (!k) continue;
    // Solo al acudiente se le pide el correo.
    const deEl = DE_ACUDIENTE.test(v) || vistos.has(k) || (k === "correo" && !/participante|estudiante|joven/.test(v));
    if (!deEl) vistos.add(k);
    const a = deEl ? acu : par;
    a[k] ||= x;
  }
  return { par, acu };
}

const igual = (a: string | null | undefined, b: string): boolean => Boolean(a && b && plano(a) === plano(b));
export function interpretar(d: DocumentoCrudo): { lectura: Lectura; enlaces: Enlaces } {
  const { par, acu } = separar(d.answers ?? []), l = d.signers ?? [], es = (s: (typeof l)[number]) => igual(s.email, acu.correo) || igual(s.name, acu.nombre);
  // Quién es el acudiente: por su correo o su nombre; si no, quien firma en segundo lugar.
  const deAcu = l.length > 1 ? (l.slice(1).find(es) ?? (es(l[0]!) ? l[0]! : l[1]!)) : undefined, deEl = l.find((s) => s !== deAcu);
  const firma = (s: (typeof l)[number] | undefined): Pick<Firmante, "firmadoEn"> => {
    const en = s && (fecha(s.signed_at) ?? (esFirmado(s.status) ? (fecha(d.last_update_at) ?? fecha(d.created_at)) : undefined));
    return en ? { firmadoEn: en } : {};
  };
  const participante: Firmante = { nombre: par.nombre || deEl?.name?.trim() || "", documento: par.documento, ciudad: par.ciudad, ...firma(deEl) };
  const hay = Boolean(deAcu || acu.nombre || acu.documento || acu.correo);
  const acudiente = hay ? { nombre: acu.nombre || deAcu?.name?.trim() || "", documento: acu.documento, ciudad: acu.ciudad, correo: acu.correo || deAcu?.email?.trim() || "", ...firma(deAcu) } : null;
  const rechazado = esRechazado(d.status) || l.some((s) => esRechazado(s.status)), motivo = d.rejected_reason?.trim().slice(0, 300);
  return {
    lectura: {
      participante, acudiente, rechazado, ...(motivo ? { motivo } : {}), lleno: Object.values(par).some(Boolean) || Object.values(acu).some(Boolean),
      // «Firmado» en ZapSign no basta: puede faltar que agregue al acudiente.
      cerrado: rechazado || (esFirmado(d.status) && Boolean(participante.firmadoEn) && (!acudiente || Boolean(acudiente.firmadoEn))),
    },
    enlaces: { ...(deEl?.sign_url ? { participante: deEl.sign_url } : {}), ...(deAcu?.sign_url ? { acudiente: deAcu.sign_url } : {}) },
  };
}
