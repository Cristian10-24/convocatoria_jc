// Los cambios que se pueden hacer en la agenda. Casi todos llevan la revisión que la persona vio: si alguien cambió algo después,
// no se guarda nada.
import { z } from "zod";
import { PAISES } from "@/shared/config/paises";
import { Config, Enlace, MAX_PANELES, PUESTOS } from "./config";

const Id = z.string().regex(/^[0-9a-f]{24}$/), N = z.number().int().positive(), revision = z.number().int().min(0), Panel = z.number().int().min(0).max(MAX_PANELES - 1);
const Ciudades = z.array(z.string().max(80)).min(1, "Elige al menos una ciudad.").max(40).transform((l) => [...new Set(l)]), Publico = z.enum(["bac", "col", "mix"]), Paneles = z.number().int().min(1).max(MAX_PANELES), Puesto = z.array(Id).max(2, "Cada puesto lleva una o dos personas.");
export const AccionAgenda = z.discriminatedUnion("accion", [
  /** `huella`: la propuesta que la persona vio. */
  z.object({ accion: z.literal("proponer"), revision, huella: z.string().max(80) }).strict(),
  z.object({ accion: z.literal("crear"), revision, pais: z.enum(PAISES), dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), horario: z.enum(["m", "t"]), ciudades: Ciudades, publico: Publico, paneles: Paneles }).strict(),
  z.object({ accion: z.literal("editar"), revision, n: N, ciudades: Ciudades, publico: Publico, paneles: Paneles }).strict(),
  z.object({ accion: z.literal("eliminar"), revision, n: N }).strict(),
  z.object({ accion: z.literal("llenar"), revision }).strict(),
  /** `de`: la jornada en que está, o a la que no asistió. */
  z.object({ accion: z.literal("mover"), revision, id: Id, de: N.nullable(), n: N, p: Panel, s: z.number().int().min(1).max(14) }).strict(),
  z.object({ accion: z.literal("quitar"), revision, id: Id, n: N }).strict(),
  z.object({ accion: z.literal("noReprogramar"), revision, id: Id }).strict(),
  z.object({ accion: z.literal("equipo"), revision, n: N, p: Panel, equipo: z.object({ cap: Puesto, j1: Puesto, j2: Puesto, sop: Puesto }).strict(), enlace: Enlace }).strict(),
  z.object({ accion: z.literal("cerrar"), revision, n: N }).strict(),
  z.object({ accion: z.literal("abrir"), revision, n: N }).strict(),
  z.object({ accion: z.literal("configurar"), revision, config: Config }).strict(),
  z.object({ accion: z.literal("jurado"), revision, id: Id, org: z.string().trim().max(80), tel: z.string().trim().max(30) }).strict(),
  /** Una nota que llegó y no se aplicó sola. */
  z.object({ accion: z.literal("revisar"), n: N, p: Panel, persona: Id, puesto: z.enum(PUESTOS), id: z.string().max(60), usar: z.boolean() }).strict(),
  z.object({ accion: z.literal("imprimi"), n: N, hojas: z.array(z.object({ p: Panel, puesto: z.enum(PUESTOS), v: N }).strict()).min(1).max(MAX_PANELES * PUESTOS.length) }).strict(),
]);
export type AccionAgenda = z.infer<typeof AccionAgenda>;
