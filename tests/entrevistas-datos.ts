// Datos inventados para las pruebas de entrevistas: una jornada con dos paneles completos y sus jurados.
import { instante } from "@/shared/config/calendario";
import type { PaisSlug } from "@/shared/config/paises";
import { panelVacio } from "@/modules/entrevistas/agenda";
import { configInicial, type Agenda, type Equipo, type Jornada, type Persona, type Usuario } from "@/modules/entrevistas/config";
import type { FuenteJurado } from "@/modules/entrevistas/jurado";
import { guardarAgenda, leerAgenda } from "@/modules/entrevistas/repository";
import type { Fuente } from "@/modules/entrevistas/service";

export const FASE = { id: "f3", nombre: "Fase 3: entrevistas", tipo: "entrevista" as const, inicio: "2027-02-23", fin: "2027-03-05", pasa: "Asistir", activa: true };
export const TODO = { paises: ["col", "ecu", "pan", "uy"] as PaisSlug[] }, ANA = { id: "a".repeat(24), nombre: "Ana" };
export const en = (local: string) => instante(local, "col"), ANTES = en("2027-02-22T10:00"), DURANTE = en("2027-02-25T09:10"), DESPUES = en("2027-02-25T13:00");
export const id = (n: number) => n.toString(16).padStart(24, "0"), jid = (n: number) => `f${n.toString(16).padStart(23, "0")}`;
export const mundo = { gente: [] as Persona[], cuentas: Array.from({ length: 12 }, (_, i): Usuario => ({ id: jid(i), nombre: `Jurado ${i}`, correo: `jurado${i}@prueba.test`, activo: true })) };
export const fuente: Fuente & FuenteJurado = {
  fase: async () => FASE, personas: async () => mundo.gente, jurados: async () => mundo.cuentas, porIds: async (ids) => mundo.gente.filter((p) => ids.includes(p.id)),
  lugares: async () => [{ id: "col|bogota", pais: "col", nombre: "Bogotá D.C." }, { id: "col|barranquilla", pais: "col", nombre: "Barranquilla" }, { id: "uy|colonia", pais: "uy", nombre: "Colonia" }, { id: "ecu|quito", pais: "ecu", nombre: "Quito" }],
};
export function persona(n: number, x: Partial<Persona> = {}): string {
  mundo.gente.push({ id: id(n), radicado: `R-${n}`, nombres: `Nombre ${n}`, apellidos: `Apellido ${n}`, pais: "col", ciudad: "Bogotá D.C.", lugar: "col|bogota", correo: `persona${n}@prueba.test`, celular: `+57 300 000 ${String(n).padStart(4, "0")}`, colegio: `Colegio ${n}`, grado: "Bachiller", egresado: true, repetida: false, ...x });
  return id(n);
}
export const equipo = (desde: number): Equipo => ({ cap: [jid(desde)], j1: [jid(desde + 1)], j2: [jid(desde + 2)], sop: [jid(desde + 3)] });
/** G1BOG: jueves 25 de febrero en la mañana. Personas 0 a 43 en el panel 1 y 44 a 87 en el 2, o las que se pidan. */
export async function conJornada(cuantas = 88, cambios: Partial<Agenda> = {}): Promise<Jornada> {
  const c = configInicial(FASE), j: Jornada = {
    n: 1, codigo: "G1BOG", pais: "col", ciudades: ["col|bogota"], dia: "2027-02-25", horario: "m", hora: c.m, publico: "bac",
    paneles: [0, 1].map((p) => ({ ...panelVacio(c), enlace: `https://video.ejemplo/${p}`, equipo: equipo(p * 4), turnos: Array.from({ length: c.tur }, (_, s) => [0, 1, 2, 3].map((k) => p * 44 + s * 4 + k).filter((n) => n < cuantas).map(id)) })),
  };
  for (let n = 0; n < cuantas; n++) persona(n);
  const a = await leerAgenda();
  if (!(await guardarAgenda({ ...a, config: c, jornadas: [j], ultimo: 1, ...cambios }, "Ana", new Date(ANTES)))) throw new Error("agenda");
  return j;
}
