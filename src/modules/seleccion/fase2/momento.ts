// En qué momento está la fase 2, con las fechas de «Fases». Al confirmarla se cierra, aunque después se amplíen las fechas.
import "server-only";
import { FASE_2 } from "@/shared/config/fases";
import { fechasDe } from "@/shared/convocatoria/fases";
import { momentoFase2, type Dias, type Momento } from "./config";
import { estaConfirmada } from "./estado";

export const diasFase2 = (): Promise<Dias> => fechasDe(FASE_2);
export async function momentoActual(ahora: number): Promise<{ dias: Dias; momento: Momento; confirmada: boolean }> {
  const [dias, confirmada] = await Promise.all([diasFase2(), estaConfirmada()]);
  return { dias, confirmada, momento: confirmada ? "terminada" : momentoFase2(dias, ahora) };
}
