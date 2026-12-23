// El formulario del código, reunido en una sola lista para el panel, y lo que resulta de aplicarle los cambios del borrador.
// Mira los cuatro países a la vez: es solo para el panel (el formulario público usa aplicar.ts con la definición de su país).
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import { CIUDAD_OTRA, DEFINICIONES } from "../config/paises";
import { PREGUNTAS } from "../config/preguntas";
import { txt } from "../config/textos";
import type { DefinicionPais, IdPaso, TipoExtra } from "../config/tipos";
import { preguntaDe } from "../mostrar";
import { esOpcional, opcionesDe } from "../opciones";
import {
  cuantas, dependientes, erroresPregunta, llevaOpciones, MAX_NUEVAS, NOMBRE_PASO, opcionesEn, ORDEN_PAISES, PASOS_FORM, porQueNoEliminar, porQueNoOcultar,
  type AccionBorrador, type Ajustes, type Cambio, type Campos, type ErroresPregunta, type Op, type Pregunta, type Uso,
} from "./modelo";

const REPETIDAS = "La usamos para reconocer inscripciones repetidas.", IDENTIFICA = "Identifica a la persona en todo el proceso.", ADULTO = "La autorización de un menor necesita los datos de su acudiente.";
const CIUDAD = "La ciudad tiene su propia pantalla en el formulario y todavía no se edita aquí. Con ella sabemos a qué sede va cada persona.";
const FIJAS: Record<string, string> = {
  ciudad: "Con ella sabemos a qué sede va cada persona.", ciudadOtra: "Con ella sabemos dónde vive quien no encuentra su ciudad.", correo: "Por ese correo avisamos cada resultado.", nombres: IDENTIFICA, apellidos: IDENTIFICA,
  tipoDocumento: REPETIDAS, tipoDocumentoOtro: REPETIDAS, documento: REPETIDAS, fechaNacimiento: "Con ella sabemos quién es menor de edad.",
  acudienteNombres: ADULTO, acudienteApellidos: ADULTO, acudienteCorreo: ADULTO, acudienteTelefono: ADULTO, acudienteRelacion: ADULTO, acudienteRelacionOtra: ADULTO,
};
const SI_O_NO = "La respuesta se guarda como Sí o No: estas opciones no cambian.";
const OPCIONES_FIJAS: Record<string, string> = {
  tipoDocumento: "Cada documento tiene su propia forma de revisar el número: estas opciones no se cambian aquí.", internet: SI_O_NO, aplicoAntes: SI_O_NO, seleccionadoAntes: SI_O_NO,
};
/** Las condiciones que el formulario ya trae (schema.ts, `camposVisibles`). */
const CONDICIONES: Record<string, Campos["si"]> = {
  ciudadOtra: { campo: "ciudad", opcion: CIUDAD_OTRA }, tipoDocumentoOtro: { campo: "tipoDocumento", opcion: "otro" }, acudienteRelacionOtra: { campo: "acudienteRelacion", opcion: "otro" },
  anioEgreso: { campo: "grado", opcion: "egresado" }, ocupacionOtra: { campo: "ocupacion", opcion: "otro" }, laboral: { campo: "ocupacion", opcion: "trabajo" }, poblacionOtra: { campo: "poblaciones", opcion: "otra" },
  canalOtro: { campo: "canal", opcion: "otro" }, embajador: { campo: "canal", opcion: "embajador" },
};
const NOTAS: Record<string, string> = { seleccionadoAntes: "En Uruguay la ve solo quien dice que ya aplicó antes.", poblaciones: "En Uruguay se pueden elegir varias. En los demás países, una sola." };
const TIPOS: Record<string, TipoExtra> = { fechaNacimiento: "fecha", anioEgreso: "numero", promedio: "numero", ciudad: "una", ocupacion: "varias", poblaciones: "varias", elementos: "varias", servicios: "varias" };

const pasoEn = (def: DefinicionPais, id: string): IdPaso | undefined => def.pasos.find((p) => p.campos.includes(id))?.id;
const DEFS = ORDEN_PAISES.map((p) => DEFINICIONES[p]);

function original(id: string): Pregunta {
  const con = DEFS.filter((d) => pasoEn(d, id)), paises = con.map((d) => d.pais), tuteo = con.filter((d) => d.config.trato === "tu");
  const en = (d: DefinicionPais) => preguntaDe(d, id), ref = tuteo[0] ?? DEFINICIONES.col, uy = en(DEFINICIONES.uy);
  const textos = Object.fromEntries(ORDEN_PAISES.map((p): [PaisSlug, Op[]] => [p, (opcionesDe(DEFINICIONES[p], id) ?? []).map((o) => ({ id: o.id, texto: txt(o.etiqueta, DEFINICIONES[p].config.trato) }))])) as Record<PaisSlug, Op[]>;
  const iguales = new Set(Object.values(textos).map((l) => JSON.stringify(l))).size === 1;
  const paso = pasoEn(con[0]!, id)!, si = paso === "acudiente" && !CONDICIONES[id] ? "menor" : CONDICIONES[id] ?? null;
  const notas = NOTAS[id] ? [NOTAS[id]] : [];
  for (const d of con) if (pasoEn(d, id) !== paso) notas.push(`En ${d.config.nombre} va en ${NOMBRE_PASO[pasoEn(d, id)!]}.`);
  for (const d of tuteo.slice(1)) {
    if (en(d).etiqueta !== en(ref).etiqueta) notas.push(`En ${d.config.nombre} hoy dice «${en(d).etiqueta}». Si cambias el texto, queda igual en los tres países de «tú».`);
    if (en(d).ayuda !== en(ref).ayuda) notas.push(`En ${d.config.nombre} hoy ${en(d).ayuda ? `la ayuda dice «${en(d).ayuda}»` : "no tiene ayuda"}. Si cambias la ayuda, queda igual en los tres países de «tú».`);
  }
  return {
    id, original: true, oculta: false, paso, paises, si, notas,
    texto: en(ref).etiqueta, vos: uy.etiqueta, ayuda: en(ref).ayuda ?? "", ayudaVos: uy.ayuda ?? "",
    tipo: TIPOS[id] ?? (textos.col.length ? "una" : "texto"),
    opciones: id === "ciudad" || iguales ? textos.col : textos,
    limites: id === "promedio" ? Object.fromEntries(ORDEN_PAISES.map((p) => [p, { ...DEFINICIONES[p].config.escalaNotas }])) : null,
    obligatoria: !esOpcional(con[0]!, id),
    ...(FIJAS[id] ? { fija: FIJAS[id] } : {}), ...(paso === "ubicacion" ? { bloqueada: CIUDAD } : {}), ...(OPCIONES_FIJAS[id] ? { opcionesFijas: OPCIONES_FIJAS[id] } : {}),
  };
}

/** Las preguntas del código, en el orden del panel: el del primer país que hace cada una. */
export const ORIGINALES: readonly Pregunta[] = (() => {
  const ids = [...new Set(DEFS.flatMap((d) => d.pasos.flatMap((p) => p.campos)))].filter((id) => id in PREGUNTAS);
  const lista = ids.map(original);
  // Las que solo hacen algunos países van junto a la que las precede en el suyo.
  return PASOS_FORM.flatMap((paso) => {
    const deEste = lista.filter((q) => q.paso === paso), orden: string[] = [];
    for (const d of DEFS) {
      let tras = -1;
      for (const id of d.pasos.find((p) => p.id === paso)?.campos ?? []) {
        if (!deEste.some((q) => q.id === id)) continue;
        if (orden.includes(id)) tras = orden.indexOf(id);
        else orden.splice(++tras, 0, id);
      }
    }
    return orden.map((id) => deEste.find((q) => q.id === id)!);
  });
})();
const ORIGINAL = new Map(ORIGINALES.map((q) => [q.id, q]));

/** Todas las preguntas con los cambios aplicados, por paso y en orden. */
export function preguntasCon(a: Ajustes): Pregunta[] {
  const lista: Pregunta[] = [
    ...ORIGINALES.filter((q) => !a.cambios[q.id]?.eliminada).map((q) => { const c: Cambio = { ...a.cambios[q.id] }; delete c.eliminada; return { ...q, ...c }; }),
    ...a.nuevas.map((q) => ({ ...q, original: false })),
  ];
  return PASOS_FORM.flatMap((paso) => {
    const deEste = lista.filter((q) => q.paso === paso), orden = a.orden[paso];
    if (!orden) return deEste;
    const puesto = (id: string) => { const i = orden.indexOf(id); return i < 0 ? orden.length : i; };
    return deEste.sort((x, y) => puesto(x.id) - puesto(y.id));
  });
}

const CAMPOS = ["texto", "vos", "ayuda", "ayudaVos", "paso", "tipo", "opciones", "limites", "paises", "si", "obligatoria"] as const satisfies readonly (keyof Campos)[];
const EN_FIJA = new Set<string>(["texto", "vos", "ayuda", "ayudaVos"]);
const camposDe = (q: Campos): Campos => Object.fromEntries(CAMPOS.map((k) => [k, q[k]])) as Campos;
const igual = (x: unknown, y: unknown): boolean => JSON.stringify(ordenado(x)) === JSON.stringify(ordenado(y));
const ordenado = (x: unknown): unknown => (Array.isArray(x) ? x.map(ordenado) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.localeCompare(q)).map(([k, v]) => [k, ordenado(v)])) : x);

/** Guarda de una pregunta del código solo lo que difiere. */
function conCambio(a: Ajustes, id: string, x: Partial<Pregunta> & { eliminada?: boolean }): Ajustes {
  const base = ORIGINAL.get(id)!, todo = { ...a.cambios[id], ...x } as Record<string, unknown>;
  const queda = Object.fromEntries(Object.entries(todo).filter(([k, v]) => !igual(v, k === "eliminada" ? false : (base as unknown as Record<string, unknown>)[k])));
  const { [id]: _, ...resto } = a.cambios;
  void _;
  return { ...a, cambios: Object.keys(queda).length ? { ...resto, [id]: queda as Cambio } : resto };
}

/**
 * Identifica las opciones: la que ya existía conserva su id aunque se le corrija el texto; la que se vuelve a escribir igual a una
 * que se quitó recupera el suyo, y las demás reciben uno nuevo. Así las respuestas guardadas nunca cambian de significado.
 */
function conIds(q: Campos, conocidas: Pregunta[], siguiente: () => string): Campos["opciones"] {
  if (!llevaOpciones(q.tipo)) return [];
  const nuevas = new Map<string, string>(), clave = (t: string) => t.toLocaleLowerCase("es").replace(/\.$/, "");
  const lista = (l: Op[], paises: readonly PaisSlug[]): Op[] => {
    const antes = conocidas.flatMap((k) => paises.flatMap((p) => opcionesEn(k, p))), usados = new Set(l.map((o) => o.id));
    return l.map((o) => {
      if (o.id && antes.some((x) => x.id === o.id)) return o;
      const vuelve = antes.find((x) => clave(x.texto) === clave(o.texto) && !usados.has(x.id))?.id;
      if (vuelve) usados.add(vuelve);
      const id = vuelve ?? nuevas.get(clave(o.texto)) ?? siguiente();
      if (!vuelve) nuevas.set(clave(o.texto), id);
      return { id, texto: o.texto };
    });
  };
  if (Array.isArray(q.opciones)) return lista(q.opciones, PAISES);
  return Object.fromEntries(ORDEN_PAISES.filter((p) => (q.opciones as Partial<Record<PaisSlug, Op[]>>)[p]).map((p) => [p, lista((q.opciones as Partial<Record<PaisSlug, Op[]>>)[p]!, [p, ...ORDEN_PAISES.filter((x) => x !== p)])]));
}

export type ResultadoAccion =
  | { ok: true; ajustes: Ajustes; siguiente: number; aviso: string; cambio: string }
  | { ok: false; titulo?: string; mensaje: string; errores: ErroresPregunta };

/** Aplica un cambio al borrador. `publicada`: lo que hoy ve el público. `siguiente`: número para los ids nuevos, que nunca se repiten. */
export function aplicarAccion(a: Ajustes, accion: AccionBorrador, uso: Uso, publicada: Ajustes, siguiente: number): ResultadoAccion {
  const lista = preguntasCon(a), nada = { ok: true as const, ajustes: a, siguiente, aviso: "", cambio: "" };
  const falla = (mensaje: string, errores: ErroresPregunta = {}, titulo?: string): ResultadoAccion => ({ ok: false, mensaje, errores, ...(titulo ? { titulo } : {}) });
  const opcionNueva = () => `o${siguiente++}`;
  const revisa = (q: Pregunta, antes?: Pregunta) => {
    const errores = erroresPregunta(q, lista, antes, uso);
    return Object.keys(errores).length ? falla("Revisa los datos marcados.", errores) : null;
  };

  if (accion.accion === "agregar") {
    if (a.nuevas.length >= MAX_NUEVAS) return falla(`Se pueden agregar hasta ${MAX_NUEVAS} preguntas.`);
    const id = `n${siguiente++}`, q = normal({ ...accion.pregunta });
    const nueva = { ...q, opciones: conIds(q, [], opcionNueva), id, oculta: false };
    const mal = revisa({ ...nueva, original: false });
    if (mal) return mal;
    const orden = a.orden[q.paso] ? { ...a.orden, [q.paso]: [...a.orden[q.paso]!, id] } : a.orden;
    return { ok: true, ajustes: { ...a, nuevas: [...a.nuevas, nueva], orden }, siguiente, aviso: "Agregaste la pregunta al borrador. El público la verá cuando publiques.", cambio: `Agregó al borrador «${q.texto}»` };
  }

  const q = lista.find((x) => x.id === accion.id);
  if (!q) return falla("Esa pregunta ya no está en el borrador.");
  const guardar = (x: Partial<Pregunta>, base = a): Ajustes => (q.original ? conCambio(base, q.id, x) : { ...base, nuevas: base.nuevas.map((n) => (n.id === q.id ? { ...n, ...x } : n)) });

  if (accion.accion === "editar") {
    if (q.bloqueada) return falla(q.bloqueada);
    const pedido = normal(accion.pregunta), antes = camposDe(q);
    // Sin texto de «vos», Uruguay usa el de «tú»: en una pregunta del código se escribe, porque allí ya tiene uno propio.
    if (q.original && !pedido.vos) pedido.vos = pedido.texto;
    const nuevos = { ...antes, ...(q.fija ? Object.fromEntries(Object.entries(pedido).filter(([k]) => EN_FIJA.has(k))) : pedido) } as Campos;
    if (!q.fija) {
      const publica = preguntasCon(publicada).find((x) => x.id === q.id);
      nuevos.opciones = q.opcionesFijas ? q.opciones : conIds(nuevos, [q, ...(publica ? [publica] : []), ...(ORIGINAL.has(q.id) ? [ORIGINAL.get(q.id)!] : [])], opcionNueva);
      if (igual(nuevos.opciones, q.opciones)) nuevos.opciones = q.opciones;
    }
    const mal = revisa({ ...q, ...nuevos }, q);
    if (mal) return mal;
    if (igual(nuevos, antes)) return nada;
    const orden = { ...a.orden };
    if (nuevos.paso !== q.paso) {
      for (const p of [q.paso, nuevos.paso]) if (orden[p]) orden[p] = orden[p].filter((x) => x !== q.id);
      if (orden[nuevos.paso]) orden[nuevos.paso] = [...orden[nuevos.paso]!, q.id];
    }
    return { ok: true, ajustes: guardar(nuevos, { ...a, orden }), siguiente, aviso: "Guardamos el cambio en el borrador. El público lo verá cuando publiques.", cambio: `Editó en el borrador «${nuevos.texto}»` };
  }

  if (accion.accion === "mover") {
    const ids = lista.filter((x) => x.paso === q.paso).map((x) => x.id), i = ids.indexOf(q.id), j = Math.min(accion.puesto, ids.length - 1);
    if (q.bloqueada) return falla(q.bloqueada);
    if (i === j) return nada;
    ids.splice(j, 0, ids.splice(i, 1)[0]!);
    const { [q.paso]: _, ...resto } = a.orden;
    void _;
    // Si queda como estaba en el código, no es un cambio.
    const deCodigo = preguntasCon({ ...a, orden: resto }).filter((x) => x.paso === q.paso).map((x) => x.id);
    return { ok: true, ajustes: { ...a, orden: igual(deCodigo, ids) ? resto : { ...resto, [q.paso]: ids } }, siguiente, aviso: `«${q.texto}» quedó en el puesto ${j + 1} de ${NOMBRE_PASO[q.paso]}, en el borrador.`, cambio: `Movió en el borrador «${q.texto}»` };
  }

  if (accion.accion === "mostrar") {
    if (accion.visible === !q.oculta) return nada;
    if (accion.visible) {
      const mal = revisa({ ...q, oculta: false }, q);
      if (mal && !mal.ok) return falla(Object.values(mal.errores)[0] ?? mal.mensaje);
      return { ok: true, ajustes: guardar({ oculta: false }), siguiente, aviso: `«${q.texto}» vuelve a verse en el borrador.`, cambio: `Volvió a mostrar en el borrador «${q.texto}»` };
    }
    const no = porQueNoOcultar(q, uso);
    if (no) return falla(no.texto, {}, no.titulo);
    // Con ella se ocultan las que dependen de su respuesta, y las que dependen de esas.
    const caen: Pregunta[] = [];
    for (let cola = [q]; cola.length; ) cola = cola.flatMap((x) => dependientes(lista, x.id)).filter((x) => !caen.includes(x) && Boolean(caen.push(x)));
    const impide = caen.map((x) => porQueNoOcultar(x, uso)).find(Boolean);
    if (impide) return falla(impide.texto, {}, impide.titulo);
    const ajustes = [q, ...caen].reduce((x, y) => (y.original ? conCambio(x, y.id, { oculta: true }) : { ...x, nuevas: x.nuevas.map((n) => (n.id === y.id ? { ...n, oculta: true } : n)) }), a);
    return { ok: true, ajustes, siguiente, aviso: `Ocultaste «${q.texto}» en el borrador${caen.length ? `, con ${caen.length === 1 ? "la pregunta que depende" : `las ${caen.length} que dependen`} de ella` : ""}.`, cambio: `Ocultó en el borrador «${q.texto}»` };
  }

  // Eliminar
  const no = porQueNoEliminar(q, uso);
  if (no) return falla(no.texto, {}, no.titulo);
  let ajustes: Ajustes = q.original ? conCambio({ ...a, cambios: Object.fromEntries(Object.entries(a.cambios).filter(([k]) => k !== q.id)) }, q.id, { eliminada: true }) : { ...a, nuevas: a.nuevas.filter((n) => n.id !== q.id) };
  if (ajustes.orden[q.paso]) ajustes = { ...ajustes, orden: { ...ajustes.orden, [q.paso]: ajustes.orden[q.paso]!.filter((x) => x !== q.id) } };
  for (const h of lista.filter((x) => x.si && x.si !== "menor" && x.si.campo === q.id)) ajustes = h.original ? conCambio(ajustes, h.id, { si: null }) : { ...ajustes, nuevas: ajustes.nuevas.map((n) => (n.id === h.id ? { ...n, si: null } : n)) };
  return { ok: true, ajustes, siguiente, aviso: `Eliminaste «${q.texto}» del borrador.`, cambio: `Eliminó del borrador «${q.texto}»` };
}

/** Deja la pregunta en la forma en que se guarda: sin datos que su tipo no usa y con la condición propia de su paso. */
function normal(q: Campos): Campos {
  const paises = ORDEN_PAISES.filter((p) => q.paises.includes(p));
  return {
    ...q, paises, si: q.paso === "acudiente" && !q.si ? "menor" : q.si,
    opciones: !llevaOpciones(q.tipo) ? [] : q.opciones,
    limites: q.tipo === "numero" ? q.limites : null,
  };
}

/** Lo que ya no se puede publicar porque cambió algo por fuera del borrador: llegaron respuestas o se creó un criterio. */
export function porQueNoPublicar(publicada: Ajustes, borrador: Ajustes, uso: Uso): string | null {
  const antes = preguntasCon(publicada), despues = preguntasCon(borrador);
  for (const q of antes) {
    const d = despues.find((x) => x.id === q.id);
    if (!d && cuantas(uso, q.id)) return `«${q.texto}» ya tiene respuestas y no se puede eliminar. Descarta el borrador o vuelve a empezar ese cambio.`;
    const no = d ? !q.oculta && d.oculta && porQueNoOcultar(d, uso) : porQueNoOcultar(q, uso);
    if (no) return no.texto;
    if (d && d.tipo !== q.tipo && cuantas(uso, q.id)) return `«${q.texto}» ya tiene respuestas: su tipo no cambia.`;
  }
  for (const d of despues) {
    if (d.oculta || d.bloqueada) continue;
    const e = Object.values(erroresPregunta(d, despues, antes.find((x) => x.id === d.id), uso))[0];
    if (e) return `«${d.texto}»: ${e}`;
  }
  return null;
}

