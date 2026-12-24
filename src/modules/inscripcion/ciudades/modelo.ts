// Ciudades de la convocatoria: la forma de lo que se guarda, cómo se aplica al formulario de UN país y las reglas de cada cambio.
// Funciones puras, sin base de datos: las usan el servidor, el panel y las pruebas.
import { z } from "zod";
import { NOMBRE_PAIS, PAISES, type PaisSlug } from "@/shared/config/paises";
import type { DefinicionPais } from "../config/tipos";

export const MAX_CERCANAS = 60;
export const MAX_SEDES_PAIS = 40;
const MAX_NOMBRE = 60;

/**
 * Una ciudad sede. `nombre`: cómo se llama la sede. `ciudad`: lo que elige en el formulario quien vive ahí; solo difieren en
 * Colonia (Uruguay), cuya ciudad es Colonia del Sacramento.
 */
export const SedeGuardada = z.object({ id: z.string().regex(/^[a-z0-9_-]{1,40}$/), pais: z.enum(PAISES), nombre: z.string().min(1), ciudad: z.string().min(1), cercanas: z.array(z.string()), activa: z.boolean() });
export type SedeGuardada = z.infer<typeof SedeGuardada>;
/** Una ciudad que el formulario ofreció y ya no ofrece: quien la había elegido puede terminar con ella. */
export const Anterior = z.object({ pais: z.enum(PAISES), sede: z.string(), ciudad: z.string(), esSede: z.boolean() });
export type Anterior = z.infer<typeof Anterior>;
export const Catalogo = z.object({ sedes: z.array(SedeGuardada), anteriores: z.array(Anterior) });
export type Catalogo = z.infer<typeof Catalogo>;

/** Las sedes que trae la definición de un país. */
export const sedesDelCodigo = (def: DefinicionPais): SedeGuardada[] => def.config.sedes.map((s) => {
  const [ciudad, cercanas] = def.reglas.ubicacion === "lista" ? [s.ciudades[0] ?? s.nombre, s.ciudades.slice(1)] : [s.nombre, s.ciudades];
  return { id: s.id, pais: def.pais, nombre: s.nombre, ciudad, cercanas: [...cercanas], activa: true };
});

/** Pone las ciudades guardadas en la definición de un país. Sin nada guardado devuelve la misma definición, sin tocarla. */
export function conCiudades(def: DefinicionPais, catalogo: Catalogo | null): DefinicionPais {
  const propias = catalogo?.sedes.filter((s) => s.pais === def.pais) ?? [], activas = propias.filter((s) => s.activa);
  // Un formulario sin ciudades no se puede enviar: el panel no lo permite, y si pasara valen las del código.
  if (!catalogo || !activas.length) return def;
  const lista = def.reglas.ubicacion === "lista";
  return {
    ...def,
    config: {
      ...def.config,
      sedes: activas.map((s) => ({ id: s.id, nombre: s.nombre, ciudades: lista ? [s.ciudad, ...s.cercanas] : s.cercanas })),
      sedesInactivas: propias.filter((s) => !s.activa).map((s) => ({ id: s.id, nombre: s.nombre })),
      ciudadesAnteriores: catalogo.anteriores.filter((a) => a.pais === def.pais).map(({ ciudad, sede, esSede }) => ({ ciudad, sede, esSede })),
    },
  };
}

// ---------- Cambios ----------
export const AccionCiudad = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("guardar"), id: z.string().max(40).nullable(), pais: z.enum(PAISES), nombre: z.string().max(200), cercanas: z.string().max(6000), activa: z.boolean() }).strict(),
  z.object({ accion: z.literal("estado"), id: z.string().max(40), activa: z.boolean() }).strict(),
  z.object({ accion: z.literal("eliminar"), id: z.string().max(40) }).strict(),
]);
export type AccionCiudad = z.infer<typeof AccionCiudad>;
export type ErroresCiudad = { nombre?: string; cercanas?: string };
export type Resultado = { ok: true; catalogo: Catalogo; aviso: string; /** Vacío: no cambió nada. */ cambio: string } | { ok: false; mensaje: string; errores: ErroresCiudad };

export const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const limpio = (s: string) => s.replace(/\s+/g, " ").trim();
const nombreBueno = (s: string) => s.length <= MAX_NOMBRE && /^[\p{L}\p{M}\p{N} .'’()-]+$/u.test(s) && (s.match(/\p{L}/gu)?.length ?? 0) >= 2;

/** Las ciudades cercanas como se escriben en el panel. La ciudad de la sede va primero si se llama distinto. */
export const cercanasVisibles = (s: SedeGuardada): string[] => (s.ciudad === s.nombre ? s.cercanas : [s.ciudad, ...s.cercanas]);

function separar(texto: string): string[] {
  const vistas = new Set<string>();
  return texto.split(/[,;\n]/).map(limpio).filter((c) => c && !vistas.has(sinTildes(c)) && vistas.add(sinTildes(c)));
}

const ofrecidas = (c: Catalogo, pais: PaisSlug): Anterior[] =>
  c.sedes.filter((s) => s.pais === pais && s.activa).flatMap((s) => [{ pais, sede: s.id, ciudad: s.ciudad, esSede: true }, ...s.cercanas.map((ciudad) => ({ pais, sede: s.id, ciudad, esSede: false }))]);

/** Anota lo que se dejó de ofrecer y olvida lo que volvió, o lo que era de una sede eliminada. */
function conAnteriores(antes: Catalogo, sedes: SedeGuardada[], pais: PaisSlug): Catalogo {
  const nuevo = { sedes, anteriores: antes.anteriores }, hoy = new Set(ofrecidas(nuevo, pais).map((a) => a.ciudad)), ids = new Set(sedes.map((s) => s.id));
  const porCiudad = new Map([...antes.anteriores.filter((a) => a.pais === pais), ...ofrecidas(antes, pais)].map((a) => [a.ciudad, a]));
  return { sedes, anteriores: [...antes.anteriores.filter((a) => a.pais !== pais), ...[...porCiudad.values()].filter((a) => !hoy.has(a.ciudad) && ids.has(a.sede))] };
}

function idNuevo(nombre: string, usados: Set<string>): string {
  const base = sinTildes(nombre).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "ciudad";
  // «otra» es lo que se guarda de quien no encuentra su ciudad.
  for (let n = base === "otra" ? 2 : 1; ; n++) { const id = n === 1 ? base : `${base}_${n}`; if (!usados.has(id)) return id; }
}

const mal = (mensaje: string, errores: ErroresCiudad = {}): Resultado => ({ ok: false, mensaje, errores });
const NO_ESTA = "Esa ciudad ya no está en la lista. Recarga la página.";

/** Aplica un cambio. `enUso`: alguien la tiene en su inscripción o en un formulario sin terminar. */
export function aplicarCambio(antes: Catalogo, a: AccionCiudad, enUso: (id: string) => boolean): Resultado {
  const actual = a.id === null ? null : antes.sedes.find((s) => s.id === a.id);
  if (actual === undefined) return mal(NO_ESTA);
  const pais = actual?.pais ?? (a as { pais: PaisSlug }).pais, propias = antes.sedes.filter((s) => s.pais === pais), P = NOMBRE_PAIS[pais];
  const listo = (sedes: SedeGuardada[], aviso: string, cambio: string): Resultado => ({ ok: true, catalogo: conAnteriores(antes, sedes, pais), aviso, cambio });
  const esUltima = Boolean(actual?.activa) && propias.filter((s) => s.activa).length === 1;
  const ULTIMA = `${actual?.nombre} es la única ciudad activa de ${P}. Agrega o activa otra antes.`;
  const poner = (s: SedeGuardada) => antes.sedes.map((x) => (x.id === s.id ? s : x));

  if (a.accion === "eliminar") {
    if (enUso(actual!.id)) return mal(`${actual!.nombre} ya tiene personas. Solo puedes desactivarla.`);
    if (esUltima) return mal(ULTIMA);
    return listo(antes.sedes.filter((s) => s.id !== actual!.id), `Eliminaste ${actual!.nombre}.`, `Eliminó ${actual!.nombre} (${P})`);
  }

  const choque = (ciudades: string[], id: string | null) => {
    const buscadas = new Set(ciudades.map(sinTildes));
    for (const s of propias) if (s.id !== id) for (const c of [s.nombre, s.ciudad, ...s.cercanas]) if (buscadas.has(sinTildes(c))) return { ciudad: c, sede: s };
    return null;
  };

  if (a.accion === "estado") {
    if (actual!.activa === a.activa) return { ok: true, catalogo: antes, aviso: "", cambio: "" };
    if (!a.activa && esUltima) return mal(ULTIMA);
    return listo(poner({ ...actual!, activa: a.activa }), a.activa ? `${actual!.nombre} ya aparece en el formulario.` : `${actual!.nombre} ya no aparece en el formulario.`, `${a.activa ? "Activó" : "Desactivó"} ${actual!.nombre} (${P})`);
  }

  const nombre = limpio(a.nombre), escritas = separar(a.cercanas), errores: ErroresCiudad = {};
  if (!nombre) errores.nombre = "Escribe el nombre de la ciudad.";
  else if (!nombreBueno(nombre)) errores.nombre = "Usa solo letras, números, puntos y guiones. Máximo 60 caracteres.";
  else {
    const x = choque([nombre], actual?.id ?? null);
    if (x) errores.nombre = sinTildes(x.sede.nombre) === sinTildes(nombre) ? `${x.sede.nombre} ya está en ${P}.` : `${x.sede.nombre} ya la tiene como ciudad cercana. Quítala de ahí primero.`;
  }
  const rara = escritas.find((c) => !nombreBueno(c)), x = choque(escritas, actual?.id ?? null);
  if (rara) errores.cercanas = `Revisa «${rara.slice(0, 40)}»: usa solo letras, números, puntos y guiones, y separa las ciudades con comas.`;
  else if (escritas.length > MAX_CERCANAS) errores.cercanas = `Máximo ${MAX_CERCANAS} ciudades cercanas.`;
  else if (x) errores.cercanas = `${x.sede.nombre} ya tiene ${x.ciudad}.`;
  if (errores.nombre || errores.cercanas) return mal("Revisa los campos marcados.", errores);
  if (!actual && propias.length >= MAX_SEDES_PAIS) return mal(`${P} ya tiene ${MAX_SEDES_PAIS} ciudades.`);
  if (actual && esUltima && !a.activa) return mal(ULTIMA);

  // Si la ciudad de la sede se llama distinto y sigue en la lista, sigue siendo la principal.
  const principal = actual && actual.ciudad !== actual.nombre && sinTildes(nombre) !== sinTildes(actual.ciudad) ? escritas.find((c) => sinTildes(c) === sinTildes(actual.ciudad)) : undefined;
  const ciudad = principal ?? nombre, cercanas = escritas.filter((c) => ![nombre, ciudad].map(sinTildes).includes(sinTildes(c)));
  if (!actual) {
    const s: SedeGuardada = { id: idNuevo(nombre, new Set(antes.sedes.map((y) => y.id))), pais, nombre, ciudad, cercanas, activa: a.activa };
    return listo([...antes.sedes, s], a.activa ? `Listo. ${nombre} quedó en el formulario de ${P}.` : `Listo. Guardamos ${nombre}, sin mostrarla en el formulario.`, `Agregó ${nombre} (${P})${a.activa ? "" : ", inactiva"}`);
  }
  const nueva: SedeGuardada = { ...actual, nombre, ciudad, cercanas, activa: a.activa };
  const cambios = [
    ...(nombre !== actual.nombre ? [`nombre, ahora ${nombre}`] : []),
    ...(cercanasVisibles(nueva).join("|") !== cercanasVisibles(actual).join("|") ? ["ciudades cercanas"] : []),
    ...(a.activa !== actual.activa ? [a.activa ? "activa" : "inactiva"] : []),
  ];
  if (!cambios.length) return { ok: true, catalogo: antes, aviso: "", cambio: "" };
  return listo(poner(nueva), `Listo. Guardamos los cambios de ${nombre}.`, `Cambió ${actual.nombre} (${P}): ${cambios.join("; ")}`);
}
