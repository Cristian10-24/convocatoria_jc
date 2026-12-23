// Cómo va la selección, en cifras por ciudad, para «Inicio». Cuenta igual que las pantallas de cada fase: con las decisiones
// cambiadas a mano y solo con los países de quien mira.
import "server-only";
import type { PaisSlug } from "@/shared/config/paises";
import { conDecisiones as decisiones1, verFase1 } from "./fase1/service";
import { leerAvance } from "./fase2/avance";
import { estadoAvance, estadoValor, verFase2Panel, conDecisiones as decisiones2 } from "./fase2/service";
import type { Alcance, Inscripciones, Personas } from "./tipos";

export type Confirmacion = "no" | "a_medias" | "si";
export type ResumenFase1 = {
  confirmada: Confirmacion; simulada: boolean; vieja: boolean;
  /** Países que todavía reciben inscripciones: impiden confirmar. */
  abiertos: PaisSlug[];
  /** «col|bogota» → personas en la simulación y cuántas pasan. */
  lugares: Record<string, { total: number; pasan: number }>;
};
export type ResumenFase2 = {
  confirmada: Confirmacion; simulada: boolean; vieja: boolean; sinRegla: boolean;
  lugares: Record<string, { completos: number; pasan: number }>;
  sinAcceso: number; porEnviar: number; correosFallidos: number; porRevisar: number;
  /** Les faltan la prueba y las preguntas. */
  faltanDos: Partial<Record<PaisSlug, number>>;
};
export type ResumenSeleccion = { fase1: ResumenFase1; /** null: nadie ha llegado, porque la fase 1 no está confirmada. */ fase2: ResumenFase2 | null };

const confirmacion = (c: { lista: boolean } | null): Confirmacion => (!c ? "no" : c.lista ? "si" : "a_medias");

export async function resumenSeleccion(fuentes: { inscripciones: Inscripciones; personas: Personas }, alcance: Alcance, ahora = Date.now()): Promise<ResumenSeleccion> {
  const { vista, fase } = await verFase1(fuentes, alcance, ahora);
  const lugares: ResumenFase1["lugares"] = {};
  for (const r of await decisiones1(fase, alcance)) {
    const l = (lugares[r.lugar] ??= { total: 0, pasan: 0 });
    l.total++;
    if (r.queda) l.pasan++;
  }
  const fase1: ResumenFase1 = { confirmada: confirmacion(vista.confirmada), simulada: Boolean(fase.simulacion), vieja: Boolean(vista.viejo), abiertos: vista.abiertos.map((a) => a.pais), lugares };
  return { fase1, fase2: vista.confirmada ? await resumenFase2(fuentes, alcance, ahora) : null };
}

async function resumenFase2(fuentes: { inscripciones: Inscripciones; personas: Personas }, alcance: Alcance, ahora: number): Promise<ResumenFase2> {
  const [{ vista, fase }, avance] = await Promise.all([verFase2Panel(fuentes, alcance, ahora), leerAvance(fuentes.personas, alcance)]);
  const r: ResumenFase2 = { confirmada: confirmacion(vista.confirmada), simulada: Boolean(fase.simulacion), vieja: Boolean(vista.viejo), sinRegla: !fase.regla, lugares: {}, sinAcceso: 0, porEnviar: 0, correosFallidos: 0, porRevisar: 0, faltanDos: {} };
  const lugar = (id: string) => (r.lugares[id] ??= { completos: 0, pasan: 0 });
  for (const a of avance) {
    const estado = estadoAvance(a);
    if (estado === "completo") lugar(a.p.lugar).completos++;
    if (estado === "dos") r.faltanDos[a.p.pais] = (r.faltanDos[a.p.pais] ?? 0) + 1;
    if (estadoValor(a) === "por") r.porRevisar++;
    if (a.correo === null) r.sinAcceso++;
    else if (a.correo === "por") r.porEnviar++;
    else if (a.correo === "fallido") r.correosFallidos++;
  }
  for (const x of await decisiones2(fase, alcance)) if (x.queda) lugar(x.lugar).pasan++;
  return r;
}
