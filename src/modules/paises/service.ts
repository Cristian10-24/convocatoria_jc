// Reglas de «Países y fechas»: qué ve el panel y cómo se guarda un cambio. No sabe de HTTP ni de permisos (los exige la
// ruta). El servidor vuelve a ajustar y validar con su propia hora: la del navegador puede estar mal.
import "server-only";
import { z } from "zod";
import { erroresDe, normalizar, Programacion } from "@/shared/config/calendario";
import { etapaDe, programacionDe, type Etapa } from "@/shared/config/convocatoria";
import type { PaisSlug } from "@/shared/config/paises";
import { documentosPaises, guardarPais } from "@/shared/convocatoria/almacen";
import { fechaMovimiento, movimientosDe } from "./historial";
import { filasDeCambio, textoDeCambio } from "./textos";

/** `version`: la que la persona tenía a la vista. 0 = el país nunca se había guardado desde el panel. */
export const CuerpoCambio = Programacion.extend({ version: z.number().int().min(0) }).strict();
export type CuerpoCambio = z.infer<typeof CuerpoCambio>;

export type VistaPais = { pais: PaisSlug; version: number; programacion: Programacion; etapa: Etapa; ultimoCambio: string };
export type FilaHistorial = { id: string; pais: PaisSlug; fecha: string; quien: string; cambio: string };
export type VistaPaises = { ahora: number; paises: VistaPais[]; historial: FilaHistorial[] };

const ORDEN: readonly PaisSlug[] = ["col", "ecu", "pan", "uy"];
const MAX_HISTORIAL = 100;

export async function vistaPaises(ahora = Date.now()): Promise<VistaPaises> {
  const { docs, config } = await documentosPaises();
  const movimientos = docs.flatMap((d) => movimientosDe(d.pais, d.historial, ahora)).sort((a, b) => b.en - a.en);
  const paises = ORDEN.map((pais) => {
    const m = movimientos.find((x) => x.pais === pais);
    const ultimoCambio = m ? `${fechaMovimiento(m.en).split(",")[0]}, ${m.quien ? `por ${m.quien}` : "automático"}` : "Sin cambios desde el panel";
    return { pais, version: docs.find((d) => d.pais === pais)?.version ?? 0, programacion: programacionDe(pais, config), etapa: etapaDe(pais, config), ultimoCambio };
  });
  const historial = movimientos.slice(0, MAX_HISTORIAL).map((m) => ({ id: `${m.pais}-${m.en}-${m.quien ?? "auto"}`, pais: m.pais, fecha: fechaMovimiento(m.en), quien: m.quien ?? "Automático", cambio: m.cambio }));
  return { ahora, paises, historial };
}

/** Lo que guardó la otra persona, para que quien edita decida con qué quedarse. */
export type Conflicto = { version: number; programacion: Programacion; por: string; cambio: string };
export type ResultadoCambio =
  | { ok: true; cambio: string }
  | { ok: false; error: "datos_invalidos"; errores: Record<string, string> }
  | { ok: false; error: "conflicto"; actual: Conflicto };

export async function cambiarPais(pais: PaisSlug, cuerpo: CuerpoCambio, actor: { id: string; nombre: string }, ahora = Date.now()): Promise<ResultadoCambio> {
  const { version, ...pedida } = cuerpo;
  const { docs, config } = await documentosPaises();
  const doc = docs.find((d) => d.pais === pais);
  const antes = programacionDe(pais, config);
  if ((doc?.version ?? 0) === version) {
    const nueva = normalizar(pedida, antes, pais, ahora);
    const errores = erroresDe(nueva, pais, ahora);
    if (Object.keys(errores).length) return { ok: false, error: "datos_invalidos", errores };
    const filas = filasDeCambio(antes, nueva, pais, ahora);
    if (!filas.length) return { ok: true, cambio: "" };
    if (await guardarPais(pais, version, nueva, { en: new Date(ahora), por: actor.nombre, usuarioId: actor.id, antes, despues: nueva })) return { ok: true, cambio: textoDeCambio(filas) };
  }
  // Alguien guardó antes: se devuelve lo que quedó.
  const fresco = await documentosPaises();
  const actual = fresco.docs.find((d) => d.pais === pais);
  const ultimo = actual?.historial.at(-1);
  return {
    ok: false, error: "conflicto",
    actual: {
      version: actual?.version ?? 0, programacion: programacionDe(pais, fresco.config), por: ultimo?.por ?? "Otra persona",
      cambio: ultimo ? textoDeCambio(filasDeCambio(ultimo.antes, ultimo.despues, pais, ultimo.en.getTime())) : "",
    },
  };
}
