// Los cambios de la selección final. Todos llevan la revisión que la persona vio: si alguien cambió algo después, no se guarda.
import { z } from "zod";
import { Cupos, MIN_MOTIVO, Porcentajes, Puntos, Reglas } from "./config";

const Id = z.string().regex(/^[0-9a-f]{24}$/), Lugar = z.string().regex(/^(col|pan|ecu|uy)\|[a-z0-9_-]{1,40}$/), revision = z.number().int().min(0);
const motivo = z.string().trim().min(MIN_MOTIVO, `Escribe el motivo, con al menos ${MIN_MOTIVO} letras.`).max(500, "Escribe máximo 500 letras.");
/** null: la fórmula general. */
const donde = Lugar.nullable();
export const AccionFinal = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("porcentajes"), revision, lugar: donde, valor: Porcentajes }).strict(),
  z.object({ accion: z.literal("puntos"), revision, lugar: donde, valor: Puntos }).strict(),
  z.object({ accion: z.literal("reglas"), revision, lugar: donde, valor: Reglas }).strict(),
  z.object({ accion: z.literal("crearPropia"), revision, lugar: Lugar }).strict(),
  z.object({ accion: z.literal("usarGeneral"), revision, lugar: Lugar }).strict(),
  z.object({ accion: z.literal("cupos"), revision, lugar: Lugar, valor: Cupos }).strict(),
  z.object({ accion: z.literal("quitarCupos"), revision, lugar: Lugar }).strict(),
  z.object({ accion: z.literal("mano"), revision, id: Id, da: z.enum(["si", "no"]), motivo }).strict(),
  z.object({ accion: z.literal("quitarMano"), revision, id: Id }).strict(),
  z.object({ accion: z.literal("empate"), revision, lugar: Lugar, elegidos: z.array(Id).min(1).max(200), motivo }).strict(),
  z.object({ accion: z.literal("meta"), revision, lugar: Lugar, que: z.enum(["pun", "libre"]), motivo }).strict(),
  /** `huella`: el resultado que la persona vio. */
  z.object({ accion: z.literal("confirmar"), revision, lugares: z.array(Lugar).min(1).max(200), huella: z.string().max(80) }).strict(),
  z.object({ accion: z.literal("reabrir"), revision, lugar: Lugar, motivo }).strict(),
]);
export type AccionFinal = z.infer<typeof AccionFinal>;
