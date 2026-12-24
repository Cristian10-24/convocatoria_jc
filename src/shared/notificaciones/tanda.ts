// Envío de muchos correos seguidos, por tandas: cada petición del panel dura menos de un minuto y la página pide la siguiente.
// Si varios seguidos fallan, el problema es del servicio: se detiene en vez de marcar a todo el mundo como fallido.
import "server-only";
import { notificador, type Correo, type ResultadoEnvio } from "./notificador";

/** Por debajo del límite inicial de Amazon SES fuera de pruebas (14 por segundo), para no chocar con otros correos. */
const PAUSA_MS = 100;
const A_LA_VEZ = 10;
/** La función dura máximo 60 s y cada envío, hasta 18 s con su reintento. */
const MAX_TANDA_MS = 35_000;
const FALLOS_SEGUIDOS = 10;
const ESPERA_REINTENTO_MS = 1_500;
/** Cuánto se reserva a una persona mientras sale su correo. Después, otro proceso la puede tomar. */
export const PLAZO_ENVIO_MS = 60_000;

let esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const esperaReal = esperar;
/** Solo para pruebas. */
export function usarEsperaEnvio(f?: (ms: number) => Promise<void>): void { esperar = f ?? esperaReal; }

export async function enviarConReintento(c: Correo): Promise<ResultadoEnvio> {
  const r = await notificador().enviar(c);
  if (r.ok || r.desactivado) return r;
  await esperar(ESPERA_REINTENTO_MS);
  return notificador().enviar(c);
}

export type Tanda = { enviados: number; fallidos: number; quedan: number; detenido: boolean };
/** `enviar` responde null cuando ya no corresponde escribirle a esa persona. `parar` detiene la tanda antes de la siguiente. */
export async function hacerTanda<T>(faltan: readonly T[], enviar: (x: T) => Promise<boolean | null>, max = Infinity, parar?: () => boolean): Promise<Tanda> {
  const inicio = Date.now(), t: Tanda = { enviados: 0, fallidos: 0, quedan: 0, detenido: false }, enCurso = new Set<Promise<void>>(), hasta = Math.min(max, faltan.length);
  let seguidos = 0, i = 0;
  for (; i < hasta && Date.now() - inicio < MAX_TANDA_MS; i++) {
    if (seguidos >= FALLOS_SEGUIDOS) { t.detenido = true; break; }
    if (enCurso.size >= A_LA_VEZ) await Promise.race(enCurso);
    if (parar?.()) break;
    const envio: Promise<void> = enviar(faltan[i]!).then((ok) => {
      if (ok) { t.enviados++; seguidos = 0; } else if (ok === false) { t.fallidos++; seguidos++; }
    }).finally(() => enCurso.delete(envio));
    enCurso.add(envio);
    await esperar(PAUSA_MS);
  }
  await Promise.all(enCurso);
  t.detenido ||= seguidos >= FALLOS_SEGUIDOS;
  t.quedan = faltan.length - i;
  return t;
}
