// Revisión del archivo de accesos antes de guardar. Función pura: decide qué filas entran y explica las que no. Ante la
// duda una fila no entra, para que nadie reciba el acceso de otra persona.
import { normalizarUsuario, type Credenciales } from "../cifrado";
import type { Tabla } from "./archivo";
import { enlaceValido, type TipoProblema } from "./config";

/** Columna de cada dato. `enlace: null`: todas las personas usan `url`. */
export type Relacion = { numero: number; usuario: number; clave: number; enlace: number | null; url?: string };
export type Problema = { fila: number; numero: string; usuario: string; tipo: TipoProblema; motivo: string };
export type Contexto = {
  /** Personas de la fase 2, por número de inscripción. */
  personas: ReadonlyMap<string, { id: string; repetida: boolean }>;
  /** Números del archivo que existen aunque no estén en la fase 2. */
  existentes: ReadonlySet<string>;
  conAcceso: ReadonlySet<string>;
  /** Dueño del usuario entre los accesos ya cargados. */
  duenoDe: (usuario: string) => string | undefined;
};
export type Correcta = Credenciales & { id: string };
export type Revision = { total: number; correctas: Correcta[]; conservan: number; cambian: number; problemas: Problema[] };

const formato = new Intl.NumberFormat("es", { useGrouping: "always" });
export const normalizarNumero = (t: string): string => t.replace(/^'/, "").replace(/\s+/g, "").toUpperCase();

export function revisar(tabla: Tabla, r: Relacion, ya: "dejar" | "cambiar", ctx: Contexto): Revision {
  const filas = tabla.filas.map((f) => {
    const celda = (i: number | null) => (i === null ? { texto: r.url ?? "" } : (f.celdas[i] ?? { texto: "" }));
    const [n, u, c, e] = [celda(r.numero), celda(r.usuario), celda(r.clave), celda(r.enlace)];
    return { fila: f.numero, numero: normalizarNumero(n.texto), usuario: u.texto, clave: c.texto, enlace: e.texto, alterada: n.alterada ?? u.alterada ?? c.alterada ?? e.alterada };
  });
  const agrupar = (clave: (f: (typeof filas)[number]) => string) => {
    const m = new Map<string, number[]>();
    for (const f of filas) { const k = clave(f); if (k) m.set(k, [...(m.get(k) ?? []), f.fila]); }
    return m;
  };
  const porNumero = agrupar((f) => f.numero);
  const porUsuario = agrupar((f) => normalizarUsuario(f.usuario));
  const otras = (lista: number[], fila: number) => {
    const o = lista.filter((x) => x !== fila);
    return `${o.length === 1 ? "la fila" : "las filas"} ${o.slice(0, 3).map((x) => formato.format(x)).join(", ")}${o.length > 3 ? " y otras" : ""}`;
  };

  // Quienes van a recibir un acceso nuevo sueltan el usuario que tenían: otra persona del archivo puede usarlo.
  const reciben = new Set(ya === "cambiar" ? filas.flatMap((f) => ctx.personas.get(f.numero)?.id ?? []) : []);

  const salida: Revision = { total: filas.length, correctas: [], conservan: 0, cambian: 0, problemas: [] };
  for (const f of filas) {
    const p = ctx.personas.get(f.numero);
    const mal = (tipo: TipoProblema, motivo: string) => { salida.problemas.push({ fila: f.fila, numero: f.numero.slice(0, 40), usuario: f.usuario.slice(0, 80), tipo, motivo }); };
    if (!f.numero) { mal("datos", "No trae número de inscripción"); continue; }
    if (!p) { mal("lista", ctx.existentes.has(f.numero) ? "La persona no está en la fase 2" : "Ese número de inscripción no existe"); continue; }
    if (p.repetida) { mal("lista", "Está marcada como «Repetida»"); continue; }
    const veces = porNumero.get(f.numero)!;
    if (veces.length > 1) { mal("repetida", `La misma persona está en ${otras(veces, f.fila)}`); continue; }
    if (ya === "dejar" && ctx.conAcceso.has(p.id)) { salida.conservan++; continue; }
    if (f.alterada) { mal("datos", f.alterada); continue; }
    if (!f.usuario) { mal("datos", "No trae usuario"); continue; }
    if (!f.clave) { mal("datos", "No trae contraseña"); continue; }
    if (f.usuario.length > 200 || f.clave.length > 200) { mal("datos", "El usuario o la contraseña es demasiado largo"); continue; }
    if (!f.enlace) { mal("datos", "No trae enlace"); continue; }
    if (!enlaceValido(f.enlace)) { mal("datos", "El enlace no es válido: debe empezar por https://"); continue; }
    const iguales = porUsuario.get(normalizarUsuario(f.usuario))!;
    if (iguales.length > 1) { mal("usuario", `El mismo usuario está en ${otras(iguales, f.fila)}`); continue; }
    const dueno = ctx.duenoDe(f.usuario);
    if (dueno && dueno !== p.id && !reciben.has(dueno)) { mal("usuario", "Otra persona ya tiene ese usuario"); continue; }
    if (ctx.conAcceso.has(p.id)) salida.cambian++;
    salida.correctas.push({ id: p.id, usuario: f.usuario, clave: f.clave, enlace: f.enlace });
  }
  // Si a quien iba a soltar su usuario no le entró el nuevo, conserva el anterior, y nadie más lo puede recibir. Quitar una
  // fila puede afectar a otra, así que se repite hasta que no cambie nada.
  for (let cambio = true; cambio;) {
    const entran = new Set(salida.correctas.map((c) => c.id));
    const choca = (c: Correcta) => { const d = ctx.duenoDe(c.usuario); return d !== undefined && d !== c.id && !entran.has(d); };
    const quedan = salida.correctas.filter((c) => {
      if (!choca(c)) return true;
      const f = filas.find((x) => ctx.personas.get(x.numero)?.id === c.id)!;
      salida.problemas.push({ fila: f.fila, numero: f.numero, usuario: f.usuario.slice(0, 80), tipo: "usuario", motivo: "Otra persona ya tiene ese usuario" });
      if (ctx.conAcceso.has(c.id)) salida.cambian--;
      return false;
    });
    cambio = quedan.length !== salida.correctas.length;
    salida.correctas = quedan;
  }
  salida.problemas.sort((a, b) => a.fila - b.fila);
  return salida;
}
