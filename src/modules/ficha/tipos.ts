// Lo que muestra la ficha. Un módulo no importa de otro: `src/app/_datos/ficha.ts` reúne los datos de cada uno.
import type { ReactNode } from "react";

export type EstadoPaso = "ok" | "no" | "curso" | "espera" | "nada";
export type Paso = { id: string; nombre: string; estado: EstadoPaso; resultado: string; puntos?: string; motivo?: string; fecha?: string; quien?: string };
/** Fase en la que terminó su participación. */
export type Fuera = { fase: string; motivo: string; quien: string; fecha: string };
export type Chip = { texto: string; clase: string };

export type FilaCorreo = {
  id: string; nombre: string; para: string; estado: Chip; motivo?: string; fecha: string;
  /** Solo si quien mira puede enviarlo otra vez. */
  reenviar?: { url: string; cuerpo: Record<string, string>; a: string };
};
export type DatosFicha = {
  id: string; nombre: string; radicado: string; lugar: string; edad: string; menor: boolean;
  chip: Chip; repetida: boolean; pasos: Paso[]; fuera: Fuera | null; alertas: string[];
  acudiente: { nombre: string; valor: string }[] | null;
  correos: FilaCorreo[];
  /** Cuándo son las fases que todavía no tienen pantalla: «Las entrevistas van del 23 feb al 5 mar 2027.» */
  entrevistas: string; contratos: string;
  /** Contenido de otros módulos. `fase2` y `entrevista` son null si no llegó a esa fase. */
  datos: ReactNode; fase2: ReactNode | null; entrevista: ReactNode | null; editar: ReactNode | null; comenta: boolean;
};
