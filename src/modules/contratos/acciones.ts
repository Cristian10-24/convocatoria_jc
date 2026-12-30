// Lo que el panel puede pedir en Contratos y Lista de espera.
import { z } from "zod";
import { EDADES, MAX_MOTIVO, MIN_MOTIVO, Plantilla } from "./config";
import { PAISES } from "@/shared/config/paises";

const Id = z.string().regex(/^[0-9a-f]{24}$/), Revision = z.number().int().min(0), LugarZ = z.string().regex(/^[a-z]{2,3}\|[a-z0-9_-]{1,40}$/), deCiudad = { lugar: LugarZ, revision: Revision, id: Id };
/** Sin conexión a ZapSign el panel no sabe quién firmó: quien mueve un cupo dice que lo revisó allá, y por qué lo hace. */
const SinZapsign = z.object({ revisado: z.literal(true), motivo: z.string().trim().min(MIN_MOTIVO, `Escribe el motivo, con al menos ${MIN_MOTIVO} letras.`).max(MAX_MOTIVO) }).strict().optional();
export const Accion = z.discriminatedUnion("accion", [
  /** `desde`: cuándo empezó esta actualización. Se repite con el mismo hasta que no quede nada por leer. */
  z.object({ accion: z.literal("actualizar"), desde: z.number().int().min(0) }).strict(),
  z.object({ accion: z.literal("plantilla"), revision: Revision, valor: Plantilla }).strict(),
  z.object({ accion: z.literal("quitarPlantilla"), revision: Revision, pais: z.enum(PAISES), edad: z.enum(EDADES), lugar: LugarZ }).strict(),
  z.object({ accion: z.literal("unir"), token: z.string().min(1).max(100), id: Id }).strict(),
  /** Quién recibiría el cupo de esta persona. */
  z.object({ accion: z.literal("siguiente"), lugar: LugarZ, id: Id }).strict(),
  z.object({ accion: z.literal("pasar"), ...deCiudad, /** A quién, tal como se vio. */ a: Id, sinZapsign: SinZapsign }).strict(),
  z.object({ accion: z.literal("devolver"), ...deCiudad, sinZapsign: SinZapsign }).strict(),
  z.object({ accion: z.literal("noAcepta"), ...deCiudad }).strict(),
  z.object({ accion: z.literal("vuelve"), ...deCiudad }).strict(),
  /** Alguien abrió WhatsApp para escribirle: queda en su seguimiento. */
  z.object({ accion: z.literal("whatsapp"), lugar: LugarZ, id: Id }).strict(),
]);
export type Accion = z.infer<typeof Accion>;
