// La tabla del jurado en su navegador. Cada cambio se guarda primero en el equipo, en su propia clave, y luego se envía. Solo se
// borra del equipo cuando el servidor confirma que lo tiene. Sin conexión todo queda esperando y se envía solo cuando vuelve.
// Un mismo cambio puede llegar dos veces (dos pestañas, una respuesta que se perdió): el servidor lo reconoce por su `id`.
import { OPS_POR_ENVIO, type Puesto } from "./config";
import type { AccionJurado, Op, OpHecha, Tabla } from "./jurado";
import { CAMPOS_NOTA, VACIOS, type Campo, type Valores } from "./notas";

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
export type Respuesta<T> = { ok: true; datos: T } | { ok: false; status: number; mensaje: string };
export type Servidor = { leer(): Promise<Respuesta<Tabla>>; enviar(a: AccionJurado): Promise<Respuesta<{ ops?: OpHecha[] }>> };
export type Red = "ok" | "ing" | "red" | "env" | "sesion";
export type EstadoMesa = { tabla: Tabla; /** Con lo que falta por enviar encima. */ notas: Record<string, Valores>; presencia: Record<string, Valores["pre"]>; pendientes: number; casillas: ReadonlySet<string>; red: Red; ultimo: number | null; desfase: number; avisos: string[]; /** El navegador no deja guardar en el equipo. */ sinAlmacen: boolean };
type Guardada = Op & { orden: number };

const LETRAS = 40_000, PREFIJO = "jc_ent_";
const prefijo = (yo: string, n: number) => `${PREFIJO}${yo}_${n}_`;
function leerOps(a: Almacen, inicio: string): Guardada[] {
  const l: Guardada[] = [];
  for (let i = 0; i < a.length; i++) {
    const k = a.key(i);
    if (!k?.startsWith(inicio)) continue;
    try { const o = JSON.parse(a.getItem(k) ?? "") as Guardada; if (o.id && o.persona && o.campo) l.push(o); } catch { /* Una clave dañada no detiene a las demás. */ }
  }
  return l.sort((x, y) => x.en - y.en || x.orden - y.orden);
}
const limpia = (g: Guardada): Op => { const o: Op & { orden?: number } = { ...g }; delete o.orden; return o; };
/** Los primeros que caben en un envío. */
function tanda(l: readonly Guardada[], maximo: number): Guardada[] {
  const van: Guardada[] = [];
  let letras = 0;
  for (const o of l) { letras += new Blob([JSON.stringify(o)]).size; if (van.length && (van.length >= maximo || letras > LETRAS)) break; van.push(o); }
  return van;
}

export class Mesa {
  private ops: Guardada[]; private tabla: Tabla; private red: Red = "ok"; private ultimo: number | null = null; private desfase: number; private avisos: string[] = []; private sinAlmacen = false;
  /** Pudieron llegar al servidor: ya no se editan, el siguiente cambio parte de ellos. */
  private tocadas: Set<string>;
  private girando = false; private otra = false; private maximo = OPS_POR_ENVIO; private orden = 0; private oyentes = new Set<() => void>(); private foto: EstadoMesa | null = null; private estuvoSinRed = false;
  constructor(private yo: string, inicial: Tabla, private almacen: Almacen | null, private servidor: Servidor, private reloj: () => number = Date.now, private nuevoId: () => string = () => crypto.randomUUID()) {
    this.tabla = inicial; this.desfase = inicial.ahora - reloj();
    this.ops = almacen ? leerOps(almacen, prefijo(yo, inicial.n)) : []; this.tocadas = new Set(this.ops.map((o) => o.id));
    if (!almacen) this.sinAlmacen = true;
    this.primera = { tabla: inicial, notas: inicial.notas, presencia: inicial.presencia, pendientes: 0, casillas: new Set(), red: "ok", ultimo: null, desfase: 0, avisos: [], sinAlmacen: false };
  }
  /** Lo mismo que pintó el servidor, sin lo que haya en el equipo: así la página no cambia mientras se conecta. */
  readonly primera: EstadoMesa;
  oir = (f: () => void) => { this.oyentes.add(f); return () => { this.oyentes.delete(f); }; };
  private decir() { this.foto = null; this.oyentes.forEach((f) => f()); }
  private puestoDe(campo: Campo): Puesto { return (CAMPOS_NOTA as readonly string[]).includes(campo) ? this.tabla.escribeEn : this.tabla.puesto; }
  private ultimaOp(persona: string, campo: Campo): Guardada | undefined { const p = this.puestoDe(campo); return this.ops.findLast((o) => o.persona === persona && o.campo === campo && o.puesto === p); }
  valor(persona: string, campo: Campo): string | number { return this.ultimaOp(persona, campo)?.valor ?? (this.tabla.notas[persona] ?? VACIOS)[campo]; }
  ver = (): EstadoMesa => {
    if (this.foto) return this.foto;
    const notas: Record<string, Valores> = { ...this.tabla.notas }, presencia = { ...this.tabla.presencia }, casillas = new Set<string>();
    for (const o of this.ops) {
      if (o.puesto !== this.puestoDe(o.campo)) continue;
      notas[o.persona] = { ...(notas[o.persona] ?? VACIOS), [o.campo]: o.valor };
      if (o.campo === "pre" && this.tabla.marcaAsistencia) presencia[o.persona] = o.valor as Valores["pre"];
      casillas.add(`${o.persona}-${o.campo}`);
    }
    return (this.foto = { tabla: this.tabla, notas, presencia, pendientes: this.ops.length, casillas, red: this.red, ultimo: this.ultimo, desfase: this.desfase, avisos: this.avisos, sinAlmacen: this.sinAlmacen });
  };
  private escribir(o: Guardada) {
    if (!this.almacen) return;
    try { this.almacen.setItem(prefijo(this.yo, this.tabla.n) + o.id, JSON.stringify(o)); this.sinAlmacen = false; } catch { this.sinAlmacen = true; }
  }
  private olvidar(id: string) { this.ops = this.ops.filter((o) => o.id !== id); this.tocadas.delete(id); try { this.almacen?.removeItem(prefijo(this.yo, this.tabla.n) + id); } catch { /* Se volverá a enviar: no hace daño. */ } }
  /** Escribe en una casilla. Queda en el equipo antes de volver. */
  poner(persona: string, campo: Campo, valor: string | number): void {
    const hay = this.valor(persona, campo), previa = this.ultimaOp(persona, campo);
    if (hay === valor) return;
    const en = this.reloj() + this.desfase;
    if (campo === "com" && previa && !this.tocadas.has(previa.id)) { const o = { ...previa, valor, en }; this.ops = this.ops.map((x) => (x.id === o.id ? o : x)); this.escribir(o); }
    else { const o: Guardada = { id: this.nuevoId(), persona, puesto: this.puestoDe(campo), campo, valor, base: hay, en, orden: ++this.orden } as Guardada; this.ops = [...this.ops, o]; this.escribir(o); }
    if (this.red === "ok") this.red = "ing";
    this.ultimo = en;
    this.decir();
  }
  quitarAvisos = () => { this.avisos = []; this.decir(); };
  private avisar(t: string) { if (!this.avisos.includes(t)) this.avisos = [...this.avisos, t]; }
  private fallo(status: number) { this.red = status === 401 || status === 403 ? "sesion" : "red"; if (this.red === "red") this.estuvoSinRed = true; }
  /** Envía lo que falta y vuelve a leer la tabla. Nunca hay dos vueltas al tiempo: así una lectura vieja no pisa lo que se acaba de guardar. */
  girar = async (): Promise<boolean> => {
    if (this.girando) { this.otra = true; return true; }
    this.girando = true;
    try {
      do {
        this.otra = false;
        while (this.ops.length) {
          const van = tanda(this.ops, this.maximo);
          for (const o of van) this.tocadas.add(o.id);
          if (this.estuvoSinRed && this.red !== "sesion") this.red = "env"; else if (this.red === "ok") this.red = "ing";
          this.decir();
          const r = await this.servidor.enviar({ accion: "notas", ops: van.map(limpia) });
          if (!r.ok) {
            // Un cambio que el servidor no entiende no puede detener a los demás.
            if (r.status === 400 && van.length > 1) { this.maximo = 1; continue; }
            if (r.status === 400) { this.olvidar(van[0]!.id); this.avisar(`Un cambio no se pudo guardar: ${r.mensaje}`); continue; }
            this.fallo(r.status); this.decir();
            return false;
          }
          const de = new Map((r.datos.ops ?? []).map((x) => [x.id, x.queda]));
          if (!van.some((o) => de.has(o.id))) { this.fallo(0); this.decir(); return false; }
          for (const o of van) {
            const queda = de.get(o.id);
            if (!queda) continue;
            if (queda === "guardada" && o.puesto === this.puestoDe(o.campo)) this.tabla = { ...this.tabla, notas: { ...this.tabla.notas, [o.persona]: { ...(this.tabla.notas[o.persona] ?? VACIOS), [o.campo]: o.valor } } };
            if (queda === "revisar") this.avisar("Una nota tuya llegó cuando la jornada ya estaba cerrada o el equipo había cambiado. No se perdió: el equipo organizador la revisa.");
            if (queda === "no") this.avisar("Un cambio era de una persona que no está en tu panel y no se guardó.");
            this.olvidar(o.id);
          }
          this.decir();
        }
        this.maximo = OPS_POR_ENVIO;
        const r = await this.servidor.leer();
        if (!r.ok) { this.fallo(r.status); if (r.status === 404) { this.red = "ok"; this.avisar("Ya no estás en el equipo de este panel. Vuelve a Mis jornadas."); } this.decir(); return false; }
        this.tabla = r.datos; this.desfase = r.datos.ahora - this.reloj(); this.red = this.ops.length ? "ing" : "ok"; this.estuvoSinRed = false;
        this.decir();
      } while (this.otra || this.ops.length);
      return true;
    } finally { this.girando = false; }
  };
}

/** Envía lo que quedó en el equipo de otras jornadas. Devuelve cuántos cambios siguen esperando. */
export async function enviarSobrantes(yo: string, a: Almacen, enviar: (n: number, x: AccionJurado) => Promise<Respuesta<{ ops?: OpHecha[] }>>): Promise<{ enviados: number; quedan: number }> {
  const jornadas = new Set<number>(), inicio = `${PREFIJO}${yo}_`;
  for (let i = 0; i < a.length; i++) { const k = a.key(i); if (k?.startsWith(inicio)) jornadas.add(Number(k.slice(inicio.length).split("_")[0])); }
  let enviados = 0, quedan = 0;
  for (const n of jornadas) {
    for (;;) {
      const l = leerOps(a, prefijo(yo, n)), van = tanda(l, OPS_POR_ENVIO);
      if (!van.length) break;
      const r = await enviar(n, { accion: "notas", ops: van.map(limpia) }), listas = r.ok ? (r.datos.ops ?? []) : [];
      for (const o of listas) a.removeItem(prefijo(yo, n) + o.id);
      enviados += listas.length;
      if (!listas.length) { quedan += l.length; break; }
    }
  }
  return { enviados, quedan };
}
