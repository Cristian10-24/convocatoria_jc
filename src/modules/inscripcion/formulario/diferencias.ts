// Qué cambia entre lo publicado y el borrador, para la lista del panel y para revisar antes de publicar. Funciones puras.
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";
import {
  condicionTexto, limitesTexto, llevaOpciones, NOMBRE_PASO, NOMBRE_TIPO, opcionesEn, ORDEN_PAISES, paisesTexto, PASOS_FORM, type Pregunta,
} from "./modelo";

export type TipoDiferencia = "Nueva" | "Modificada" | "Oculta" | "Visible otra vez" | "Eliminada" | "Orden";
export type FilaDiferencia = { nombre: string; antes?: string; ahora: string };
export type Diferencia = { id: string; tipo: TipoDiferencia; texto: string; paso: string; paises: PaisSlug[]; filas: FilaDiferencia[] };

const siNo = (b: boolean) => (b ? "Sí" : "No");

function opciones(a: Pregunta, q: Pregunta): FilaDiferencia[] {
  if (!llevaOpciones(q.tipo) || !llevaOpciones(a.tipo)) return [];
  const porCambio = new Map<string, PaisSlug[]>();
  for (const p of ORDEN_PAISES.filter((x) => q.paises.includes(x) && a.paises.includes(x))) {
    const x = opcionesEn(a, p), y = opcionesEn(q, p), partes: string[] = [];
    const mas = y.filter((o) => !x.some((z) => z.id === o.id)), menos = x.filter((o) => !y.some((z) => z.id === o.id));
    const otras = y.flatMap((o) => { const z = x.find((w) => w.id === o.id); return z && z.texto !== o.texto ? [`«${z.texto}» por «${o.texto}»`] : []; });
    if (mas.length) partes.push(`Agregaste: ${mas.map((o) => o.texto).join(", ")}.`);
    if (menos.length) partes.push(`Quitaste: ${menos.map((o) => o.texto).join(", ")}.`);
    if (otras.length) partes.push(`Cambiaste el texto: ${otras.join(", ")}.`);
    if (!partes.length && y.map((o) => o.id).join() !== x.map((o) => o.id).join()) partes.push("Cambiaste el orden.");
    if (partes.length) porCambio.set(partes.join(" "), [...(porCambio.get(partes.join(" ")) ?? []), p]);
  }
  return [...porCambio].map(([ahora, en]) => ({ nombre: en.length === q.paises.length ? "Opciones" : `Opciones en ${en.map((p) => NOMBRE_PAIS[p]).join(", ")}`, ahora }));
}

/** `respuestas`: cuántas personas respondieron cada pregunta. */
export function diferencias(antes: readonly Pregunta[], ahora: readonly Pregunta[], respuestas: (id: string) => number): Diferencia[] {
  const salida: Diferencia[] = [];
  for (const q of ahora) {
    const a = antes.find((x) => x.id === q.id), base = { id: q.id, texto: q.texto, paso: NOMBRE_PASO[q.paso], paises: q.paises };
    if (!a) {
      salida.push({ ...base, tipo: "Nueva", filas: [{ nombre: "Tipo", ahora: NOMBRE_TIPO[q.tipo] }, { nombre: "Cuándo se muestra", ahora: condicionTexto(q, ahora) }, { nombre: "Países", ahora: paisesTexto(q.paises) }, { nombre: "Obligatoria", ahora: siNo(q.obligatoria) }] });
      continue;
    }
    const filas: FilaDiferencia[] = [];
    const compara = (nombre: string, x: string, y: string) => { if (x !== y) filas.push({ nombre, antes: x || "Sin texto", ahora: y || "Sin texto" }); };
    compara("Pregunta", a.texto, q.texto);
    if (q.paises.includes("uy")) compara("Pregunta en Uruguay", a.vos || a.texto, q.vos || q.texto);
    compara("Ayuda", a.ayuda, q.ayuda);
    if (q.paises.includes("uy")) compara("Ayuda en Uruguay", a.ayudaVos, q.ayudaVos);
    compara("Tipo", NOMBRE_TIPO[a.tipo], NOMBRE_TIPO[q.tipo]);
    if (a.tipo === "numero" && q.tipo === "numero") compara("Valores", limitesTexto(a), limitesTexto(q));
    compara("Paso", NOMBRE_PASO[a.paso], NOMBRE_PASO[q.paso]);
    compara("Países", paisesTexto(a.paises), paisesTexto(q.paises));
    compara("Obligatoria", siNo(a.obligatoria), siNo(q.obligatoria));
    if (JSON.stringify(a.si) !== JSON.stringify(q.si)) compara("Cuándo se muestra", condicionTexto(a, antes), condicionTexto(q, ahora));
    filas.push(...opciones(a, q));
    if (a.oculta !== q.oculta) {
      const n = respuestas(q.id);
      salida.push({ ...base, tipo: q.oculta ? "Oculta" : "Visible otra vez", filas: [{ nombre: "Respuestas", ahora: n ? `Se conservan las ${n.toLocaleString("es")} que ya hay.` : "Todavía no hay." }, ...filas] });
    } else if (filas.length) salida.push({ ...base, tipo: "Modificada", filas });
  }
  for (const a of antes) if (!ahora.some((q) => q.id === a.id)) salida.push({ id: a.id, texto: a.texto, paso: NOMBRE_PASO[a.paso], paises: a.paises, tipo: "Eliminada", filas: [{ nombre: "Respuestas", ahora: "No tenía." }] });
  for (const p of PASOS_FORM) {
    const siguen = antes.filter((a) => a.paso === p && ahora.some((q) => q.id === a.id && q.paso === p)).map((a) => a.id);
    const quedan = ahora.filter((q) => q.paso === p && siguen.includes(q.id)).map((q) => q.id);
    if (siguen.join() !== quedan.join()) salida.push({ id: `orden-${p}`, tipo: "Orden", texto: NOMBRE_PASO[p], paso: NOMBRE_PASO[p], paises: [...ORDEN_PAISES], filas: [{ nombre: "Paso", ahora: "Cambiaste el orden de sus preguntas. Queda igual en todos los países." }] });
  }
  return salida;
}
