// Convierte respuestas (ids) en texto legible para el resumen del formulario y el panel. Función pura.
// Las opciones salen de la definición del país; las que son iguales en todos, de config/preguntas.ts.
import { PREGUNTAS } from "./config/preguntas";
import { txt } from "./config/textos";
import type { DefinicionPais, TextoTrato } from "./config/tipos";
import { opcionesAceptadas } from "./opciones";
import { CIUDAD_OTRA, type Borrador, type DatosInscripcion } from "./schema";

export { opcionesDe } from "./opciones";

type TextoPregunta = { etiqueta: TextoTrato; ayuda?: TextoTrato; placeholder?: string };

/** Etiqueta, ayuda y ejemplo de una pregunta: lo propio del país gana a lo común. */
export function preguntaDe(def: DefinicionPais, campo: string): { etiqueta: string; ayuda?: string; placeholder?: string } {
  const comun = (PREGUNTAS as Record<string, TextoPregunta | undefined>)[campo];
  const propia = def.extras?.[campo] ?? def.etiquetas?.[campo];
  const tr = def.config.trato;
  const etiqueta = propia?.etiqueta ?? comun?.etiqueta ?? campo;
  const ayuda = propia?.ayuda ?? comun?.ayuda;
  return { etiqueta: txt(etiqueta, tr), ayuda: ayuda ? txt(ayuda, tr) || undefined : undefined, placeholder: comun?.placeholder };
}

/** La inscripción guardada con la forma que espera `textoRespuesta` (la del borrador del formulario). */
export function aBorrador(doc: DatosInscripcion): Borrador {
  const plano: Record<string, unknown> = { ...doc };
  if (doc.acudiente) {
    plano.acudienteNombres = doc.acudiente.nombres;
    plano.acudienteApellidos = doc.acudiente.apellidos;
    plano.acudienteCorreo = doc.acudiente.correo;
    plano.acudienteTelefono = doc.acudiente.telefono;
    plano.acudienteRelacion = doc.acudiente.relacion;
    plano.acudienteRelacionOtra = doc.acudiente.relacionOtra;
  }
  // Números como se escriben en español (9,5), igual que en el formulario.
  for (const [k, v] of Object.entries(plano)) if (typeof v === "number") plano[k] = k === "anioEgreso" ? String(v) : v.toLocaleString("es");
  if (doc.extra) plano.extra = Object.fromEntries(Object.entries(doc.extra).map(([k, v]) => [k, typeof v === "number" ? v.toLocaleString("es", { useGrouping: false }) : v]));
  return plano as Borrador;
}

/** Texto de una respuesta, o "" si está vacía. */
export function textoRespuesta(def: DefinicionPais, campo: string, d: Borrador): string {
  const extra = def.extras?.[campo];
  const valor = extra ? d.extra?.[campo] : (d as Record<string, unknown>)[campo];
  if (valor === undefined || valor === "" || (Array.isArray(valor) && !valor.length)) return "";
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  if (campo === "ciudad" && valor === CIUDAD_OTRA) return d.ciudadOtra || "Otra";
  if (campo === "sede" && valor === CIUDAD_OTRA) return d.ciudadOtra ? `${d.ciudadOtra} (otra ciudad)` : "Otra ciudad";
  if ((campo === "fechaNacimiento" || extra?.tipo === "fecha") && typeof valor === "string") {
    const [a, m, dia] = valor.split("-");
    return a && m && dia ? `${dia}/${m}/${a}` : valor;
  }
  const lista = opcionesAceptadas(def, campo);
  const etiqueta = (id: string) => {
    const o = lista.find((x) => x.id === id);
    return o ? txt(o.etiqueta, def.config.trato).replace(/\.$/, "") : id;
  };
  return Array.isArray(valor) ? valor.map((x) => etiqueta(String(x))).join(", ") : etiqueta(String(valor));
}
