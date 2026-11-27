// Trabajo que corre DESPUÉS de responder (p. ej. el correo de confirmación). En Next usa after(): Vercel mantiene
// viva la función hasta que termina, sin demorar la respuesta. Fuera de una petición (pruebas, scripts) after()
// lanza; entonces la tarea corre igual, suelta, y las pruebas pueden esperarla con esperarSegundoPlano().
import "server-only";
import { after } from "next/server";

const sueltas = new Set<Promise<void>>();

export function enSegundoPlano(nombre: string, tarea: () => Promise<unknown>): void {
  // Un error aquí nunca llega a quien pidió la tarea: solo queda en el log, sin datos personales.
  const segura = async () => {
    try {
      await tarea();
    } catch (e) {
      console.error(`[${nombre}] Falló en segundo plano:`, e instanceof Error ? e.name : "error");
    }
  };
  try {
    after(segura);
  } catch {
    const p = segura().finally(() => sueltas.delete(p));
    sueltas.add(p);
  }
}

/** Solo para pruebas y scripts: espera a que terminen las tareas sueltas. */
export async function esperarSegundoPlano(): Promise<void> {
  while (sueltas.size) await Promise.all([...sueltas]);
}
