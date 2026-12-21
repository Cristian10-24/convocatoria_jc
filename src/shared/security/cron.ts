// Tareas programadas: Vercel las llama con "Authorization: Bearer <CRON_SECRET>". Sin la variable no se acepta ninguna.
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { entorno } from "@/shared/config/env";

const huella = (t: string) => createHash("sha256").update(t).digest();

export function esTareaProgramada(req: Request): boolean {
  const secreto = entorno().CRON_SECRET;
  if (!secreto || secreto.length < 16) return false;
  return timingSafeEqual(huella(req.headers.get("authorization") ?? ""), huella(`Bearer ${secreto}`));
}
