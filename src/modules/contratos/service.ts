// Contratos y lista de espera. Se firma en ZapSign: el panel lee en qué va cada contrato y hace el seguimiento. Una ciudad entra
// aquí cuando la selección final la confirma. Reglas:
// - Un contrato se reconoce por el documento que el participante escribió en la plantilla. Lo que no coincide se une a mano.
// - Un cupo nunca pasa solo: lo decide una persona, y el servidor vuelve a calcular quién sigue.
// - Sin conexión el panel no sabe quién firmó: a nadie se le da por vencido, y mover un cupo pide haberlo revisado en ZapSign.
// - Con una lectura vieja de ZapSign no se le escribe a nadie ni se pasa un cupo: alguien pudo firmar hace un momento.
import "server-only";
import { diaCorto, hoyBogota, sumarDias } from "@/shared/config/fases";
import { PAISES, type PaisSlug } from "@/shared/config/paises";
import type { Accion } from "./acciones";
import { estadoContrato, siguiente, situacion, type Confirmada, type Situacion, type Titular } from "./calculo";
import { anios, conPunto, cuando, cuantas, falta, FRESCA_MS, nombrePlantilla, plantillaDe, UNA_META, vistaEstado, type Edad, type Estado, type Lugar, type Meta, type Plantilla } from "./config";
import { FalloFirma, type Enlaces, type Lectura } from "./firma";
import { anotarFallo, anotarLectura, ciudadVacia, guardarCiudad, guardarLectura, guardarLista, guardarPlantillas, leerCiudades, leerConfig, leerDocumentos, unirDocumento, type Ciudad, type Config, type Documento } from "./repository";
import { mismoNombre, numeroDocumento, plano, seParecen } from "./texto";
import { servicioFirma } from "./zapsign";

export type Persona = {
  id: string; radicado: string; nombre: string; /** Solo los nombres. */ nombres: string; pais: PaisSlug; correo: string; telefono: string; fechaNacimiento: string; documento: string;
  /** El contacto de la inscripción. Quien firma por un menor sale del contrato, y puede ser otra persona. */
  acudiente: { nombre: string; correo: string; telefono: string; relacion: string } | null;
};
export type Comentario = { id: string; texto: string; por: string; en: number };
export type CiudadFinal = Confirmada & { lugar: string; confirmacion: string; en: Date; /** El puntaje solo lo ve quien ve datos sensibles. */ reservado: boolean };
/** Lo que necesita de otros módulos (`src/app/_datos/contratos.ts`). */
export type Fuente = {
  confirmadas(): Promise<CiudadFinal[]>;
  lugares(): Promise<Lugar[]>;
  personas(ids: string[]): Promise<Map<string, Persona>>;
  /** Último día de la fase de contratos. */
  hasta(): Promise<string | null>;
  /** Lo que el equipo ha anotado de cada persona, lo más reciente primero. */
  seguimiento(ids: string[]): Promise<Map<string, Comentario[]>>;
  comentar(id: string, texto: string, actor: Actor, en: Date): Promise<void>;
};
export type Actor = { id: string; nombre: string };
export type Alcance = { paises: readonly PaisSlug[]; verSensibles: boolean };
export type Permisos = { /** Pasar cupos y unir documentos. */ cupos: boolean; /** Cambiar las plantillas y enviar correos. */ plantillas: boolean; /** Anotar el seguimiento. */ comenta: boolean };

type Fallo = { ok: false; error: "datos" | "conflicto" | "no_encontrado" | "sin_permiso" | "servicio"; mensaje: string };
export type Resultado = { ok: true; aviso: string; /** Para la auditoría: sin nombres de postulantes. */ cambio: string } | Fallo;
const no = (mensaje: string, error: Fallo["error"] = "datos"): Fallo => ({ ok: false, error, mensaje });
const CONFLICTO = "Alguien hizo un cambio mientras tanto y no guardamos el tuyo. Recarga la página para ver lo último.";
const YA_NO = "Esta persona ya no está en esta ciudad. Recarga la página.";
export const SIN_ZAPSIGN = "ZapSign no responde. Inténtalo otra vez en unos minutos.";

// ---------- Leer ----------

export type Una = { lugar: Lugar; final: CiudadFinal; mov: Ciudad; s: Situacion };
/** Un documento lleno que no coincide con nadie que tenga cupo. `sugerida`: por el nombre, si solo hay una posible. */
export type Raro = { doc: Documento; motivo: string; sugerida?: string };
export type Contexto = {
  config: Config; /** Todas las ciudades confirmadas: los documentos se comparan con toda la gente. */ todas: Una[]; /** Las de sus países. */ ciudades: Una[];
  gente: Map<string, Persona>; /** El contrato de cada persona. */ docs: Map<string, Documento>; raros: Raro[];
  hasta: string | null; limite: number | null; ahora: number; hoy: string; /** null: ZapSign está conectado. */ sinConexion: string | null;
  /** Sin conexión, o todavía sin leer: «Sin empezar» no se puede afirmar. */ sinDatos: boolean; /** Nunca se ha leído nada de ZapSign: ninguna cifra de firmas es cierta. */ nadaLeido: boolean;
};
const NADA = new Date(0);
/** Lo que se lee de ZapSign empieza un día antes de la primera ciudad confirmada: los documentos de antes son de otra cosa. */
const desdeCuando = (l: readonly CiudadFinal[]): Date => new Date(`${sumarDias(new Date(Math.min(...l.map((f) => f.en.getTime()))).toISOString().slice(0, 10), -1)}T00:00:00Z`);

export async function contexto(fuente: Fuente, alcance: Pick<Alcance, "paises">, ahora = Date.now()): Promise<Contexto> {
  const [config, finales, lugares, movs, hasta] = await Promise.all([leerConfig(), fuente.confirmadas(), fuente.lugares(), leerCiudades(), fuente.hasta()]);
  const de = new Map(finales.map((f) => [f.lugar, f])), hoy = hoyBogota(ahora), limite = hasta ? Date.parse(`${sumarDias(hasta, 1)}T00:00:00-05:00`) : null, sinConexion = servicioFirma().impedimento();
  const base = lugares.filter((l) => de.has(l.id)).map((lugar) => {
    const final = de.get(lugar.id)!, g = movs.get(lugar.id);
    return { lugar, final, mov: g?.confirmacion === final.confirmacion ? g : { ...ciudadVacia(lugar.id, final.confirmacion), revision: g?.revision ?? 0 } };
  });
  const conCupo = base.flatMap(({ final, mov }) => [...final.sel.map((f) => f.id), ...mov.pasos.map((p) => p.a)]);
  const [gente, todos] = await Promise.all([fuente.personas(conCupo), finales.length ? leerDocumentos() : []]);
  const { docs, raros } = repartir(todos, gente);
  const real = (id: string): Estado => { const p = gente.get(id), d = docs.get(id); return estadoContrato(d?.lectura, p ? esMenor(p, d ? hoyBogota(d.creadoEn.getTime()) : hoy) : false); };
  // Solo una lectura hecha después del final del plazo dice quién no firmó a tiempo.
  const nadaLeido = !config.leidoEn, sabe = !sinConexion && limite !== null && (config.leidoEn ?? NADA).getTime() >= limite;
  const todas = base.map((x): Una => ({ ...x, s: situacion(x.final, x.mov, real, limite, ahora, sabe) }));
  return { config, todas, ciudades: todas.filter((x) => alcance.paises.includes(x.lugar.pais)), gente, docs, raros, hasta, limite, ahora, hoy, sinConexion, sinDatos: Boolean(sinConexion) || nadaLeido, nadaLeido };
}
export const esMenor = (p: Pick<Persona, "fechaNacimiento">, dia: string): boolean => anios(p.fechaNacimiento, dia) < 18;
/** Si le toca firmar con su acudiente: por su edad cuando llenó el contrato o, si no lo ha hecho, por la de hoy. */
export const esDeDos = (c: Pick<Contexto, "docs" | "hoy">, p: Persona): boolean => { const d = c.docs.get(p.id); return esMenor(p, d ? hoyBogota(d.creadoEn.getTime()) : c.hoy) || Boolean(d?.lectura?.acudiente); };
export const plantillaPara = (c: Pick<Contexto, "config" | "hoy">, lugar: Lugar, p: Persona): { edad: Edad; plantilla: Plantilla | undefined } => { const edad: Edad = esMenor(p, c.hoy) ? "men" : "may"; return { edad, plantilla: plantillaDe(c.config.plantillas, lugar, edad) }; };
/** Se leyó hace poco. Sin conexión no hay nada que leer. */
export const alDia = (c: Pick<Contexto, "config" | "ahora">): boolean => c.ahora - (c.config.leidoEn ?? NADA).getTime() < FRESCA_MS;

function repartir(todos: Documento[], gente: Map<string, Persona>): Pick<Contexto, "docs" | "raros"> {
  const porNumero = new Map<string, Persona[]>(), docs = new Map<string, Documento>(), raros: Raro[] = [];
  for (const p of gente.values()) { const n = numeroDocumento(p.documento); porNumero.set(n, [...(porNumero.get(n) ?? []), p]); }
  // Si llenó el contrato más de una vez vale el que esté firmado y, si no, el último.
  const firmado = (id: string, d: Documento) => estadoContrato(d.lectura, esMenor(gente.get(id)!, hoyBogota(d.creadoEn.getTime()))) === "fir";
  const poner = (id: string, d: Documento) => { const x = docs.get(id), f = firmado(id, d); if (!x || (f !== firmado(id, x) ? f : d.creadoEn > x.creadoEn)) docs.set(id, d); };
  for (const d of todos) {
    if (d.unido && gente.has(d.unido.id)) { poner(d.unido.id, d); continue; }
    if (d.ilegible) { raros.push({ doc: d, motivo: "No pudimos leer este documento" }); continue; }
    if (!d.lectura?.lleno) continue;
    const { participante: x } = d.lectura, n = numeroDocumento(x.documento), mismos = n ? (porNumero.get(n) ?? []) : [], con = mismos.filter((p) => seParecen(p.nombre, x.nombre));
    // El mismo número puede existir en dos países: decide el nombre completo.
    const uno = con.length > 1 ? con.filter((p) => mismoNombre(p.nombre, x.nombre)) : con;
    if (uno.length === 1) poner(uno[0]!.id, d);
    else raros.push({ doc: d, motivo: !n ? "No escribió su documento" : mismos.length ? `Escribió el documento ${x.documento}, que es de otra persona` : `Escribió el documento ${x.documento}` });
  }
  for (const r of raros) {
    const x = r.doc.lectura?.participante, posibles = x?.nombre ? [...gente.values()].filter((p) => !docs.has(p.id) && mismoNombre(p.nombre, x.nombre)) : [];
    if (posibles.length === 1) r.sugerida = posibles[0]!.id;
  }
  raros.sort((a, b) => b.doc.creadoEn.getTime() - a.doc.creadoEn.getTime());
  return { docs, raros };
}
/** Quien no ve todos los países solo ve los documentos de sus ciudades, o los que se parecen a alguien suyo. */
export function rarosDe(c: Contexto, alcance: Pick<Alcance, "paises">): Raro[] {
  if (PAISES.every((p) => alcance.paises.includes(p))) return c.raros;
  const mias = new Set(c.ciudades.map((x) => plano(x.lugar.nombre)));
  return c.raros.filter((r) => (r.sugerida && alcance.paises.includes(c.gente.get(r.sugerida)!.pais)) || mias.has(plano(r.doc.lectura?.participante.ciudad ?? "")));
}

type Chip = readonly [string, string];
export const estadoCiudad = ({ s }: Una, sinDatos: boolean): Chip =>
  s.porPasar ? ["Cupos por pasar", "chip c-alerta"] : s.completa ? ["Completa", "chip c-si"] : sinDatos && s.cuenta.por ? ["Sin datos", "chip c-no"] : !s.cuenta.fir && !s.cuenta.env && !s.cuenta.una ? ["Sin empezar", "chip c-no"] : ["En firma", "chip c-info"];
/** Plantillas que faltan en los países donde ya hay ciudades confirmadas. Una ciudad que tenga la suya no necesita la del país. */
export function plantillasQueFaltan(c: Contexto): { pais: PaisSlug; edad: Edad }[] {
  return PAISES.flatMap((pais) => (["men", "may"] as const).flatMap((edad) => (c.ciudades.some((x) => x.lugar.pais === pais && !plantillaDe(c.config.plantillas, x.lugar, edad)) ? [{ pais, edad }] : [])));
}

// ---------- Leer ZapSign ----------

const PLAZO_LECTURA_MS = 40_000, A_LA_VEZ = 6;
/** Hace `f` con cada uno, varios a la vez, hasta que se acabe el tiempo o falle el servicio. */
async function deAVarios<T>(l: readonly T[], f: (x: T) => Promise<void>, hastaMs: number): Promise<number> {
  let i = 0, hechos = 0, fallo: unknown;
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, l.length) }, async () => {
    while (i < l.length && !fallo && Date.now() < hastaMs) { const x = l[i++]!; try { await f(x); hechos++; } catch (e) { fallo = e; } }
  }));
  if (fallo && !(fallo instanceof FalloFirma)) throw fallo;
  if (fallo && !hechos) throw fallo;
  return hechos;
}
/** null: ya no existe, o no se entiende. */
async function leerUno(token: string, en: Date): Promise<{ lectura: Lectura; enlaces: Enlaces } | null> {
  try {
    const x = await servicioFirma().leer(token);
    await guardarLectura(token, en, { lectura: x.lectura });
    return x;
  } catch (e) {
    if (!(e instanceof FalloFirma) || e.tipo === "servicio") throw e;
    await guardarLectura(token, en, e.tipo);
    return null;
  }
}
/** Lee la lista completa y después los documentos que todavía pueden cambiar. Se repite con el mismo `desde` hasta que no quede nada. */
export async function actualizar(fuente: Fuente, desde: number, ahora = Date.now()): Promise<{ ok: true; leidos: number; quedan: number } | Fallo> {
  const f = servicioFirma(), sinConexion = f.impedimento();
  if (sinConexion) return no("ZapSign todavía no está conectado.", "servicio");
  const [finales, config] = await Promise.all([fuente.confirmadas(), leerConfig()]), inicio = new Date(Math.min(desde, ahora)), hastaMs = Date.now() + PLAZO_LECTURA_MS;
  if (!finales.length) return { ok: true, leidos: 0, quedan: 0 };
  try {
    if ((config.listaEn ?? NADA) < inicio) {
      const dia = desdeCuando(finales), primera = await f.listar(dia, 1), documentos = [...primera.documentos];
      const otras = Array.from({ length: primera.paginas - 1 }, (_, i) => i + 2);
      if ((await deAVarios(otras, async (n) => { documentos.push(...(await f.listar(dia, n)).documentos); }, hastaMs)) < otras.length) throw new FalloFirma("lista incompleta");
      await guardarLista([...new Map(documentos.map((d) => [d.token, d])).values()]);
      await anotarLectura({ listaEn: inicio });
    }
    const porLeer = (await leerDocumentos()).filter((d) => (d.leidoEn ?? NADA) < inicio && !(d.lectura?.cerrado && d.estado !== "abierto"));
    const leidos = await deAVarios(porLeer, async (d) => { await leerUno(d.token, inicio); }, hastaMs), quedan = porLeer.length - leidos;
    if (!quedan) await anotarLectura({ leidoEn: inicio });
    return { ok: true, leidos, quedan };
  } catch (e) {
    if (!(e instanceof FalloFirma)) throw e;
    await anotarFallo(new Date(ahora));
    return no(SIN_ZAPSIGN, "servicio");
  }
}
/** Contratos que alguien empezó después de la última lectura: sin esto, quien acaba de firmar parecería no haber empezado. */
export async function conNuevos(fuente: Fuente, alcance: Pick<Alcance, "paises">, c: Contexto): Promise<Contexto> {
  if (c.sinConexion || !c.todas.length) return c;
  const f = servicioFirma(), en = new Date(), dia = new Date((c.config.leidoEn ?? desdeCuando(c.todas.map((x) => x.final))).getTime() - 86_400_000), primera = await f.listar(dia, 1), documentos = [...primera.documentos];
  for (let n = 2; n <= primera.paginas; n++) documentos.push(...(await f.listar(dia, n)).documentos);
  await guardarLista([...new Map(documentos.map((d) => [d.token, d])).values()]);
  const vistos = new Set(documentos.map((d) => d.token)), hastaMs = Date.now() + PLAZO_LECTURA_MS, porLeer = (await leerDocumentos()).filter((d) => !d.leidoEn && vistos.has(d.token));
  if ((await deAVarios(porLeer, async (d) => { await leerUno(d.token, en); }, hastaMs)) < porLeer.length) throw new FalloFirma("lectura incompleta");
  return contexto(fuente, alcance, c.ahora);
}
/** Lee otra vez el contrato de una persona, justo antes de hacer algo que depende de él. null: no tiene, o ya no existe. */
export async function releer(c: Contexto, id: string): Promise<{ estado: Estado; enlaces: Enlaces; lectura: Documento["lectura"] } | null> {
  const d = c.docs.get(id), p = c.gente.get(id);
  if (!d || !p || c.sinConexion) return null;
  const x = await leerUno(d.token, new Date());
  if (!x) return null;
  const { lectura, enlaces } = x;
  return { estado: estadoContrato(lectura, esMenor(p, hoyBogota(d.creadoEn.getTime()))), enlaces, lectura };
}

// ---------- Cambios ----------

const ABRIO_WHATSAPP = "Abrió WhatsApp con un recordatorio";
const DE_CUPOS: readonly Accion["accion"][] = ["unir", "siguiente", "pasar", "devolver", "noAcepta", "vuelve"];
export const permitido = (p: Permisos, a: Accion["accion"]): boolean => (DE_CUPOS.includes(a) ? p.cupos : a === "plantilla" || a === "quitarPlantilla" ? p.plantillas : a === "whatsapp" ? p.comenta : true);
const sin = <T>(r: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id));

export async function cambiar(fuente: Fuente, alcance: Alcance, permisos: Permisos, actor: Actor, a: Exclude<Accion, { accion: "actualizar" | "siguiente" }>, ahora = Date.now()): Promise<Resultado> {
  if (!permitido(permisos, a.accion)) return no("Tu usuario no tiene permiso para hacer esto.", "sin_permiso");
  if (a.accion === "plantilla" || a.accion === "quitarPlantilla") return cambiarPlantilla(fuente, a);
  const c = await contexto(fuente, alcance, ahora), marca = { por: actor.nombre, usuarioId: actor.id, en: new Date(ahora) };
  if (a.accion === "unir") return unir(c, alcance, a, marca);

  const x = c.ciudades.find((y) => y.lugar.id === a.lugar);
  if (!x) return no("Esta ciudad ya no está confirmada. Recarga la página.", "no_encontrado");
  const { mov, s } = x, ciudad = x.lugar.nombre, t = s.titulares.find((y) => y.f.id === a.id);
  if (a.accion === "whatsapp") {
    if (!t || !falta(t.estado)) return no(YA_NO, "no_encontrado");
    await fuente.comentar(a.id, `${ABRIO_WHATSAPP}: ${vistaEstado(t.estado, c.sinDatos).nombre.toLowerCase()}.`, actor, new Date(ahora));
    return { ok: true, aviso: "", cambio: `abrió WhatsApp: ${c.gente.get(a.id)?.radicado ?? a.id}` };
  }
  if (mov.revision !== a.revision) return no(CONFLICTO, "conflicto");
  const guardar = async (m: Partial<Ciudad>, aviso: string, cambio: string): Promise<Resultado> => ((await guardarCiudad({ ...mov, ...m })) ? { ok: true, aviso, cambio: `${ciudad}: ${cambio}` } : no(CONFLICTO, "conflicto"));
  const quien = async (id: string) => c.gente.get(id) ?? (await fuente.personas([id])).get(id), r = (p: Persona | undefined, id: string) => p?.radicado ?? id;

  if (a.accion === "noAcepta" || a.accion === "vuelve") {
    if (!s.espera.some((f) => f.id === a.id) || Boolean(mov.no[a.id]) === (a.accion === "noAcepta")) return no(CONFLICTO, "conflicto");
    const p = await quien(a.id), n = p?.nombre ?? "La persona";
    return a.accion === "noAcepta" ? guardar({ no: { ...mov.no, [a.id]: marca } }, `${n} ya no sigue en la lista de espera.`, `no aceptó el cupo: ${r(p, a.id)}`) : guardar({ no: sin(mov.no, a.id) }, `${n} vuelve a la lista de espera.`, `volvió a la lista de espera: ${r(p, a.id)}`);
  }
  if (!t) return no(YA_NO, "no_encontrado");
  // Alguien pudo firmar hace un momento: no se decide con una lectura vieja.
  if (!c.sinConexion && !alDia(c)) return no("Los estados son de hace rato. Actualízalos con ZapSign y vuelve a intentarlo.", "conflicto");
  const p = c.gente.get(a.id), nombre = p?.nombre ?? "La persona", aMano = c.sinConexion ? a.sinZapsign : undefined;
  if (c.sinConexion && !aMano) return no(`El panel no está conectado a ZapSign y no sabe si ${(a.accion === "devolver" && t.paso && c.gente.get(t.paso.a)?.nombre) || nombre} ya firmó. Revísalo allá, confírmalo y escribe el motivo.`);
  const revisado = aMano ? " (sin conexión a ZapSign, revisado a mano)" : "";
  try {
    if (a.accion === "pasar") {
      if (t.paso) return no(`El cupo de ${nombre} ya pasó a otra persona. Recarga la página.`, "conflicto");
      if ((await releer(await conNuevos(fuente, alcance, c), a.id))?.estado === "fir" || t.real === "fir") return no(`${nombre} ya firmó su contrato: su cupo no se puede pasar. Recarga la página.`, "conflicto");
      const sigue = siguiente(x.final, s, a.id);
      if (sigue?.f.id !== a.a) return no("Cambió quién sigue en la lista. Revísalo otra vez.", "conflicto");
      const recibe = await quien(a.a);
      return guardar({ pasos: [...mov.pasos, { de: a.id, a: a.a, ...marca, ...(aMano ? { motivo: aMano.motivo } : {}) }] }, `${recibe?.nombre ?? "La persona"} tiene el cupo. Envíale el enlace de su plantilla.`, `pasó un cupo: ${r(p, a.id)} a ${r(recibe, a.a)}${revisado}`);
    }
    if (!t.paso) return no(CONFLICTO, "conflicto");
    const recibio = s.titulares.find((y) => y.f.id === t.paso!.a), otra = c.gente.get(t.paso.a)?.nombre ?? "La otra persona";
    if (!puedeDevolver(s, t)) return no(recibio?.paso ? `El cupo ya pasó de ${otra} a otra persona.` : `${otra} ya empezó su contrato: el cupo no se puede devolver.`, "conflicto");
    const hecho = await guardar({ pasos: mov.pasos.filter((y) => y !== t.paso) }, `El cupo volvió a ${nombre}.`, `devolvió un cupo: ${r(p, a.id)}${revisado}`);
    // El paso se borra al devolverlo: el motivo queda en el seguimiento de la persona.
    if (hecho.ok && aMano) await fuente.comentar(a.id, `Le devolvieron el cupo sin conexión a ZapSign. Motivo: ${aMano.motivo}`, actor, new Date(ahora));
    return hecho;
  } catch (e) {
    if (!(e instanceof FalloFirma)) throw e;
    return no(`${SIN_ZAPSIGN} El cupo sigue igual.`, "servicio");
  }
}
/** Mientras quien lo recibió no haya empezado su contrato. */
export function puedeDevolver(s: Situacion, t: Titular): boolean {
  const o = t.paso && s.titulares.find((y) => y.f.id === t.paso!.a);
  return Boolean(o && !o.paso && o.real === "por");
}

async function cambiarPlantilla(fuente: Fuente, a: Extract<Accion, { accion: "plantilla" | "quitarPlantilla" }>): Promise<Resultado> {
  const { plantillas } = await leerConfig(), v = a.accion === "plantilla" ? a.valor : a, ciudad = v.lugar ? (await fuente.lugares()).find((l) => l.id === v.lugar && l.pais === v.pais) : undefined;
  if (v.lugar && !ciudad) return no("Esa ciudad ya no existe. Recarga la página.");
  const resto = plantillas.filter((p) => !(p.pais === v.pais && p.edad === v.edad && p.lugar === v.lugar)), nombre = nombrePlantilla(v, ciudad?.nombre);
  if (a.accion === "quitarPlantilla" && resto.length === plantillas.length) return no(CONFLICTO, "conflicto");
  const repetida = a.accion === "plantilla" ? resto.find((p) => p.url === a.valor.url) : undefined;
  if (repetida && repetida.edad !== v.edad) return no(`Ese enlace ya es el de ${nombrePlantilla(repetida, (await fuente.lugares()).find((l) => l.id === repetida.lugar)?.nombre)}. Menores y mayores de edad firman plantillas distintas.`);
  if (!(await guardarPlantillas(a.revision, a.accion === "plantilla" ? [...resto, a.valor] : resto))) return no(CONFLICTO, "conflicto");
  return a.accion === "plantilla" ? { ok: true, aviso: `Guardamos la plantilla de ${nombre}.`, cambio: `guardó la plantilla: ${nombre}` } : { ok: true, aviso: `Quitamos la plantilla de ${nombre}.`, cambio: `quitó la plantilla: ${nombre}` };
}

/** Personas con cupo que todavía no tienen contrato: solo a ellas se les puede unir uno. */
export const porUnir = (c: Contexto): { id: string; lugar: Lugar }[] => c.ciudades.flatMap((x) => x.s.activos.filter((t) => t.real === "por" && !c.docs.has(t.f.id)).map((t) => ({ id: t.f.id, lugar: x.lugar })));
async function unir(c: Contexto, alcance: Alcance, a: Extract<Accion, { accion: "unir" }>, marca: { por: string; en: Date }): Promise<Resultado> {
  const p = c.gente.get(a.id);
  if (!rarosDe(c, alcance).some((r) => r.doc.token === a.token) || !p || !porUnir(c).some((x) => x.id === a.id)) return no(CONFLICTO, "conflicto");
  if (!(await unirDocumento(a.token, { id: a.id, por: marca.por, en: marca.en }))) return no(CONFLICTO, "conflicto");
  return { ok: true, aviso: conPunto(`El documento quedó unido a ${p.nombre}`), cambio: `unió un documento de ZapSign: ${p.radicado}` };
}

// ---------- Pasar el cupo ----------

export type VistaSiguiente = {
  id: string; nombre: string; detalle: string; /** null: su rol no ve el puntaje. */ puntos: number | null; razon: string; imposible: boolean; plantilla: string; sinPlantilla: boolean;
  telefonos: { nombre: string; que: string; numero: string }[];
};
/** Quién recibiría el cupo, por qué, y cómo llamarle. */
export async function verSiguiente(fuente: Fuente, alcance: Alcance, permisos: Permisos, lugar: string, id: string, ahora = Date.now()): Promise<{ ok: true; revision: number; siguiente: VistaSiguiente | null } | Fallo> {
  if (!permisos.cupos) return no("Tu usuario no tiene permiso para hacer esto.", "sin_permiso");
  const c = await contexto(fuente, alcance, ahora), x = c.ciudades.find((y) => y.lugar.id === lugar);
  if (!x?.s.activos.some((t) => t.f.id === id)) return no(YA_NO, "no_encontrado");
  const g = siguiente(x.final, x.s, id), p = g && (await fuente.personas([g.f.id])).get(g.f.id);
  if (!g || !p) return { ok: true, revision: x.mov.revision, siguiente: null };
  const { edad, plantilla } = plantillaPara(c, x.lugar, p), menor = edad === "men", ve = (m: Meta) => alcance.verSensibles || m === "col" || m === "bac";
  // Cuál es el mínimo de género solo lo sabe quien ve datos sensibles.
  const razon = g.imposible ? "Es la primera de la lista. Nadie disponible cumple todos los mínimos del grupo." : !g.salta ? "Es la primera de la lista y el grupo mantiene sus mínimos."
    : `Va antes que ${cuantas(g.salta, "persona", "personas")} con más puntaje porque el grupo necesita ${g.meta && ve(g.meta) ? `${UNA_META[g.meta]} para su mínimo` : "cumplir un mínimo"}.`;
  return {
    ok: true, revision: x.mov.revision,
    siguiente: {
      id: p.id, nombre: p.nombre, detalle: `${p.radicado} · ${anios(p.fechaNacimiento, c.hoy)} años · ${g.f.col ? "Colegio" : "Bachiller"}`, puntos: x.final.reservado && !alcance.verSensibles ? null : g.f.total, razon, imposible: g.imposible,
      plantilla: nombrePlantilla({ pais: x.lugar.pais, edad }, plantilla?.lugar ? x.lugar.nombre : undefined), sinPlantilla: !plantilla,
      telefonos: [...(menor && p.acudiente ? [{ nombre: p.acudiente.nombre, que: `${p.acudiente.relacion}, contacto de la inscripción`, numero: p.acudiente.telefono }] : []), { nombre: p.nombre, que: menor ? "Participante" : "Firma solo la persona", numero: p.telefono }],
    },
  };
}

// ---------- Para los correos ----------

export type GrupoCorreo = "si" | "rec" | "una" | "acu";
export type AEscribir = { p: Persona; lugar: Lugar; estado: Estado; plantilla: string | undefined; acudiente: { nombre: string; correo: string } | null };
/** A quién le toca cada correo, según la última lectura. Quien ya firmó nunca recibe un recordatorio. */
export function destinatarios(c: Contexto, grupo: GrupoCorreo): { lista: AEscribir[]; fuera: { motivo: string; personas: Persona[] }[] } {
  const fuera: { motivo: string; personas: Persona[] }[] = [];
  let l = c.todas.flatMap((x) => x.s.activos.flatMap((t) => { const p = c.gente.get(t.f.id), a = c.docs.get(t.f.id)?.lectura?.acudiente; return p ? [{ p, lugar: x.lugar, estado: t.estado, plantilla: plantillaPara(c, x.lugar, p).plantilla?.url, acudiente: a ? { nombre: a.nombre, correo: a.correo } : null }] : []; }));
  const saca = (motivo: string, sale: (x: AEscribir) => boolean) => { const s = l.filter(sale); if (s.length) fuera.push({ motivo, personas: s.map((x) => x.p) }); l = l.filter((x) => !sale(x)); };
  saca("Ya tienen el contrato firmado", (x) => x.estado === "fir");
  saca("Rechazaron o se les venció", (x) => x.estado === "rec" || x.estado === "ven");
  if (grupo === "si") saca("Ya empezaron su contrato", (x) => x.estado !== "por");
  if (grupo === "rec") saca("Ya firmaron, solo falta su acudiente", (x) => x.estado === "una");
  if (grupo === "una" || grupo === "acu") saca("Todavía no firma el participante", (x) => x.estado !== "una");
  if (grupo === "acu") saca("Su contrato no tiene el correo del acudiente", (x) => !/^\S+@\S+\.\S+$/.test(x.acudiente?.correo ?? ""));
  // Con el contrato empezado se abre el suyo; sin él, la plantilla.
  if (grupo === "si" || grupo === "rec") saca("Falta la plantilla de su país o ciudad", (x) => !x.plantilla);
  return { lista: l, fuera };
}
/** Justo antes de escribirle: si todavía le toca, y con qué enlace. null: ya no le toca. `falla`: no se puede, y por qué. */
export async function antesDeEscribir(c: Contexto, grupo: GrupoCorreo, x: AEscribir): Promise<{ enlace?: string } | { falla: string } | null> {
  let r: Awaited<ReturnType<typeof releer>>;
  try { r = await releer(c, x.p.id); } catch (e) { if (e instanceof FalloFirma) return { falla: "ZapSign no respondió" }; throw e; }
  if (!r) return grupo === "si" || grupo === "rec" ? { enlace: x.plantilla } : null;
  if (grupo === "si" || (grupo === "rec" ? r.estado !== "env" && r.estado !== "por" : r.estado !== "una")) return null;
  if (grupo === "una") return {};
  if (grupo === "acu") return r.enlaces.acudiente ? { enlace: r.enlaces.acudiente } : { falla: "ZapSign no entregó el enlace del acudiente" };
  return { enlace: r.enlaces.participante ?? x.plantilla };
}

// ---------- Para otros ----------

/** Quién tiene hoy un cupo en cada ciudad, y quién puede recibir ya la noticia de que no quedaron. */
export async function cuposDeHoy(fuente: Fuente): Promise<{ con: string[]; /** Su ciudad tiene todos los contratos firmados. */ sin: string[]; /** Su ciudad todavía tiene contratos por firmar. */ esperan: string[]; /** Dejaron el cupo o no lo aceptaron. */ dejaron: string[]; /** No se sabe quién firmó. */ sinDatos: boolean }> {
  const c = await contexto(fuente, { paises: PAISES }), r = { con: [] as string[], sin: [] as string[], esperan: [] as string[], dejaron: [] as string[], sinDatos: c.sinDatos };
  for (const { s } of c.todas) {
    const quedan = new Set(s.disponibles.map((f) => f.id));
    r.con.push(...s.activos.map((t) => t.f.id));
    r[s.completa ? "sin" : "esperan"].push(...quedan);
    r.dejaron.push(...s.espera.filter((f) => !quedan.has(f.id)).map((f) => f.id), ...s.titulares.filter((t) => t.paso).map((t) => t.f.id));
  }
  return r;
}
/** Alguna de estas personas ya empezó su contrato, o en su ciudad ya se movió un cupo: no se puede volver a seleccionar. */
export async function hayTramite(fuente: Fuente, ids: string[]): Promise<boolean> {
  const c = await contexto(fuente, { paises: PAISES }), estan = new Set(ids);
  // Sin saber quién firmó, basta con que alguien del equipo le haya escrito: el mensaje lleva el enlace del contrato.
  if (c.sinDatos && [...(await fuente.seguimiento(ids)).values()].some((l) => l.some((n) => n.texto.startsWith(ABRIO_WHATSAPP)))) return true;
  return c.todas.some((x) => (x.mov.pasos.length > 0 || Object.keys(x.mov.no).length > 0 || x.s.titulares.some((t) => t.real !== "por")) && [...x.final.sel, ...x.final.esp].some((f) => estan.has(f.id)));
}

export type Tramite = { cupo: "con" | "paso" | "espera" | "sin"; deLista: boolean; estado: Estado; /** El estado, como se le muestra al equipo. */ nombre: string; detalle: string; quien?: string; en?: number };
/** En qué va el cupo de una persona, para su ficha. null: su ciudad no está confirmada. */
export async function tramiteDe(fuente: Fuente, id: string, pais: PaisSlug): Promise<Tramite | null> {
  const c = await contexto(fuente, { paises: [pais] }), x = c.ciudades.find((y) => [...y.final.sel, ...y.final.esp].some((f) => f.id === id));
  if (!x) return null;
  const t = x.s.titulares.find((y) => y.f.id === id), no = x.mov.no[id];
  if (!t) return { cupo: no ? "sin" : "espera", deLista: false, estado: "por", nombre: "", detalle: no ? "No aceptó el cupo" : "", ...(no ? { quien: no.por, en: no.en.getTime() } : {}) };
  const deLista = Boolean(t.recibio), l = c.docs.get(id)?.lectura, firmo = t.real === "fir" ? Math.max(l?.participante.firmadoEn?.getTime() ?? 0, l?.acudiente?.firmadoEn?.getTime() ?? 0) : 0;
  if (t.paso) return { cupo: "paso", deLista, estado: "pas", nombre: "Pasó el cupo", detalle: t.real === "rec" ? "Rechazó la firma" : "Su cupo pasó a otra persona", quien: t.paso.por, en: t.paso.en.getTime() };
  return { cupo: "con", deLista, estado: t.estado, nombre: vistaEstado(t.estado, c.sinDatos).nombre, detalle: novedad(c, t), ...(firmo ? { en: firmo } : {}) };
}

/** Qué falta, o qué pasó, en una línea. */
export function novedad(c: Contexto, t: Titular): string {
  const p = c.gente.get(t.f.id), d = c.docs.get(t.f.id), dos = p ? esDeDos(c, p) : false, nombre = (id: string) => c.gente.get(id)?.nombre ?? "otra persona";
  if (t.estado === "pas") return `${t.real === "fir" ? "Firmó después de pasar el cupo: revísalo en ZapSign. " : ""}A ${nombre(t.paso!.a)}, ${cuando(t.paso!.en)}`;
  if (t.estado === "ven") return c.hasta ? `El plazo terminó el ${diaCorto(c.hasta)}` : "No firmó a tiempo";
  if (t.duda) return `El plazo terminó${c.hasta ? ` el ${diaCorto(c.hasta)}` : ""}. Revisa en ZapSign si firmó`;
  if (t.estado === "por") return t.recibio ? `Recibió el cupo de ${nombre(t.recibio.de)}` : c.sinDatos ? "No se sabe si ya firmó" : "Falta que llene el contrato";
  if (t.estado === "env") return dos ? "Faltan las dos firmas" : `Lo empezó el ${cuando(d!.creadoEn)}`;
  if (t.estado === "una") return d?.lectura?.acudiente ? "Falta la firma de su acudiente" : "Firmó sin acudiente: revisa que haya llenado la plantilla de menores";
  if (t.estado === "rec") return d?.lectura?.motivo ? `Motivo: ${d.lectura.motivo}` : "Rechazó la firma";
  return `El ${cuando(Math.max(d?.lectura?.participante.firmadoEn?.getTime() ?? 0, d?.lectura?.acudiente?.firmadoEn?.getTime() ?? 0))}`;
}
