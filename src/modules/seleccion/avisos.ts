// Lo que «Correos» necesita de la selección: quién pasó, quién no y a quién le falta algo. Solo personas de una fase confirmada:
// antes, la decisión puede cambiar.
import "server-only";
import { PAISES } from "@/shared/config/paises";
import { gente } from "./accesos/service";
import { conDecisiones as decisiones1 } from "./fase1/service";
import { leerFase1 } from "./fase1/repository";
import { leerAvance } from "./fase2/avance";
import { IMPEDIMENTO, type EstadoCorreo } from "./fase2/config";
import { enlacePagina, enviarAcceso, estadoCorreo, impedimento, mensajeAcceso } from "./fase2/envio";
import { leerFase2 } from "./fase2/estado";
import { momentoActual } from "./fase2/momento";
import { leerCorreos } from "./fase2/repository";
import { conDecisiones as decisiones2, estadoAvance } from "./fase2/service";
import { enFase } from "./participantes";
import type { Persona, Personas } from "./tipos";

const TODOS = { paises: PAISES };
export type Decididas = { pasan: Persona[]; noPasan: Persona[]; repetidas: Set<string> };
/** null: la fase no está confirmada, o la confirmación quedó a medias. */
export async function decididas(fase: 1 | 2, fuente: Personas): Promise<Decididas | null> {
  let noPasan: string[];
  if (fase === 1) {
    const f = await leerFase1();
    if (!f.confirmada?.lista) return null;
    noPasan = (await decisiones1(f, TODOS)).filter((r) => !r.queda).map((r) => r.inscripcion);
  } else {
    const f = await leerFase2();
    if (!f.confirmada?.lista) return null;
    noPasan = (await decisiones2(f, TODOS)).filter((r) => !r.queda).map((r) => r.inscripcion);
  }
  const pasan = await enFase(fase === 1 ? 2 : 3), ids = [...pasan, ...noPasan];
  const [personas, repetidas] = await Promise.all([fuente.porIds(ids), fuente.repetidas(ids)]);
  const de = new Map(personas.map((p) => [p.id, p])), ver = (l: string[]) => l.flatMap((id) => de.get(id) ?? []);
  return { pasan: ver(pasan), noPasan: ver(noPasan), repetidas };
}

export type RegistroAcceso = { estado: EstadoCorreo; en: number; error?: string; envios: number; lote: string };
/** Quienes tienen usuario y contraseña, y cómo va el correo de cada quien. */
export async function paraAccesos(fuente: Personas, ahora: number) {
  const [{ personas, accesos }, correos, no] = await Promise.all([gente(fuente, TODOS), leerCorreos(), impedimento(ahora)]);
  const registros = new Map<string, RegistroAcceso>();
  for (const p of personas) {
    const r = correos.get(p.id), a = accesos.get(p.id);
    if (r && a) registros.set(p.id, { estado: estadoCorreo(r, a.importacion), en: (r.enviadoEn ?? r.actualizadoEn).getTime(), envios: r.envios, lote: r.lote, ...(r.ultimoError ? { error: r.ultimoError } : {}) });
  }
  let mensaje: ReturnType<typeof mensajeAcceso> | undefined;
  return {
    con: personas.filter((p) => p.estado === "con"), sin: personas.filter((p) => p.estado === "sin"), repetidas: personas.filter((p) => p.estado === "repetida"), registros, impedimento: no && IMPEDIMENTO[no],
    enviar: async (id: string, lote: string, por: string): Promise<boolean | null> => {
      const p = personas.find((x) => x.id === id), a = accesos.get(id);
      return p && a ? enviarAcceso(p, a.importacion, { mensaje: await (mensaje ??= mensajeAcceso()), lote, por, soloSiFalta: true }) : null;
    },
  };
}

/** A quienes ya recibieron los accesos y no han completado la fase 2. `abierta`: todavía pueden hacerlo. */
export async function incompletosFase2(fuente: Personas, ahora: number): Promise<{ abierta: boolean; personas: Persona[] }> {
  const [{ momento }, avance] = await Promise.all([momentoActual(ahora), leerAvance(fuente, TODOS)]);
  return { abierta: momento === "abierta", personas: avance.filter((a) => a.correo === "enviado" && estadoAvance(a) !== "completo").map((a) => a.p) };
}
export { enlacePagina };
