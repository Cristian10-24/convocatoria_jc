// Nombres y explicaciones de «Países y fechas» (diseño aprobado, dic. 2026). Funciones puras.
import { faseDe, fechaHora, type CampoFecha, type FasePais, type Modo, type Programacion } from "@/shared/config/calendario";
import type { PaisSlug } from "@/shared/config/paises";

export const FASES: Record<FasePais, { nombre: string; clase: string; ayuda: string }> = {
  pronto: { nombre: "Muy pronto", clase: "c-no", ayuda: "Se anuncia el país, sin fecha de apertura ni cuenta regresiva. No se abre solo." },
  programada: { nombre: "Programada", clase: "c-info", ayuda: "Se abre sola en la fecha de apertura. Mientras tanto, la página del país anuncia esa fecha." },
  abierta: { nombre: "Abierta", clase: "c-si", ayuda: "Cualquiera puede inscribirse ya." },
  pausada: { nombre: "Pausada", clase: "c-alerta", ayuda: "Se detiene un rato y muestra un aviso. Nadie pierde su avance." },
  prorroga: { nombre: "En prórroga", clase: "c-alerta", ayuda: "" },
  cerrada: { nombre: "Cerrada", clase: "c-no", ayuda: "Nadie puede empezar ni enviar." },
};
export const CAMPOS: readonly { id: CampoFecha; nombre: string }[] = [
  { id: "abre", nombre: "Apertura" },
  { id: "cierra", nombre: "Cierre" },
  { id: "prorroga", nombre: "Límite de la prórroga" },
];

export const CORREO = {
  nombre: "Correo por inscripción",
  opcion: "Permitir un solo correo por inscripción",
  ayuda: "Si alguien escribe un correo que ya está en otra inscripción, el formulario le pide uno propio. Las inscripciones ya recibidas no cambian.",
  valor: (unico?: boolean) => (unico ? "Uno por inscripción" : "Se puede compartir"),
};

/** Qué cambia entre dos programaciones, visto en un mismo momento. Vacío = nada visible. */
export type FilaCambio = { nombre: string; antes: string; despues: string };
export function filasDeCambio(antes: Programacion, despues: Programacion, pais: PaisSlug, ahora: number): FilaCambio[] {
  const [a, d] = [faseDe(antes, pais, ahora), faseDe(despues, pais, ahora)];
  const filas: FilaCambio[] = a === d ? [] : [{ nombre: "Estado", antes: FASES[a].nombre, despues: FASES[d].nombre }];
  const texto = (v?: string) => (v ? fechaHora(v) : "Sin fecha");
  for (const { id, nombre } of CAMPOS) if (antes[id] !== despues[id]) filas.push({ nombre, antes: texto(antes[id]), despues: texto(despues[id]) });
  if (!antes.correoUnico !== !despues.correoUnico) filas.push({ nombre: CORREO.nombre, antes: CORREO.valor(antes.correoUnico), despues: CORREO.valor(despues.correoUnico) });
  return filas;
}
export const textoDeCambio = (filas: FilaCambio[]): string => filas.map((f) => `${f.nombre}: ${f.antes} → ${f.despues.replace(/\.$/, "")}`).join(". ") + (filas.length ? "." : "");

/** Lo que cambia al pasar a un modo, para la confirmación. */
export const EFECTO: Record<FasePais, string> = {
  cerrada: "Nadie más podrá empezar ni enviar su inscripción.",
  pausada: "El público verá un aviso de mejoras. Nadie pierde su avance.",
  abierta: "Cualquier persona del país podrá inscribirse desde ya.",
  programada: "El formulario se abrirá solo en la fecha indicada.",
  pronto: "El país se anunciará sin fecha de apertura ni cuenta regresiva, y no se abrirá solo.",
  prorroga: "Solo podrá enviar quien ya había empezado su formulario.",
};

/** Modo que aparece elegido al editar: el que corresponde a lo que pasa ahora. */
export const modoParaEditar = (p: Programacion, pais: PaisSlug, ahora: number): Modo => {
  const f = faseDe(p, pais, ahora);
  return f === "prorroga" ? "abierta" : f;
};
