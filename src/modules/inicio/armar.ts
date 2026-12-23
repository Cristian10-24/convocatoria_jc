// Qué muestra «Inicio»: la fase en la que va la convocatoria, el recorrido, lo que cada quien tiene por hacer y el avance por
// ciudad. Función pura: `src/app/_datos/inicio.ts` reúne los datos de los demás módulos, ya limitados a los países de la persona.
import { aLocal, diaDe, fechaHora, instante, limite, listaPaises, type FasePais, type Programacion } from "@/shared/config/calendario";
import { diaCorto, estadoFase, FASE_1, FASE_2, plazoFase, rango, type Fase } from "@/shared/config/fases";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";

export type Confirmacion = "no" | "a_medias" | "si";
export type DatosInicio = {
  ahora: number;
  /** Lo que la persona puede hacer. */
  puede: { fase1: boolean; fase2: boolean; accesos: boolean; correos: boolean; paises: boolean; duplicados: boolean };
  lugares: readonly { id: string; pais: PaisSlug; nombre: string }[];
  inscritos: Record<string, number>;
  /** Los países de la persona. */
  paises: readonly PaisSlug[];
  /** Los cuatro: el recorrido es el mismo para todos. */
  programacion: readonly { pais: PaisSlug; fase: FasePais; programacion: Programacion }[];
  fases: readonly Fase[];
  fase1: { confirmada: Confirmacion; simulada: boolean; vieja: boolean; abiertos: PaisSlug[]; lugares: Record<string, { total: number; pasan: number }> };
  fase2: {
    confirmada: Confirmacion; simulada: boolean; vieja: boolean; sinRegla: boolean; lugares: Record<string, { completos: number; pasan: number }>;
    sinAcceso: number; porEnviar: number; correosFallidos: number; porRevisar: number; faltanDos: Partial<Record<PaisSlug, number>>;
  } | null;
  /** Correos de confirmación de la inscripción. */
  correos: { fallidos: number; pendientes: number };
  duplicados: number;
};

export type Color = "ok" | "mal" | "alerta" | "info" | "no";
export type Etapa = { id: string; nombre: string; fechas: string; estado: "hecha" | "actual" | "abierta" | "luego"; /** null: todavía no se sabe. */ personas: number | null; nota: string };
export type Tarea = { id: string; tono: "mal" | "alerta" | "info"; titulo: string; detalle: string; href: string; boton: string };
export type FilaCiudad = { id: string; nombre: string; pais: string; href: string | null; cifras: number[]; parte: number };
export type VistaInicio = {
  actual: { nombre: string; estado: { texto: string; color: Color }; desde: string; desdeNota: string; hasta: string; hastaNota: string; personas: number; personasDe: string; personasNota: string };
  recorrido: Etapa[];
  tareas: Tarea[];
  ciudades: { explica: string; columnas: string[]; parte: string; filas: FilaCiudad[]; total: Pick<FilaCiudad, "nombre" | "cifras" | "parte">; vacias: string[] } | null;
  paises: { pais: PaisSlug; fase: FasePais; detalle: string; inscritos: number }[];
  correos: { total: number; filas: { nombre: string; detalle: string; cuantos: number; href: string }[]; pendientes: number };
};

const formato = new Intl.NumberFormat("es", { useGrouping: "always" });
export const mil = (n: number): string => formato.format(n);
const cuantas = (n: number, una: string, varias: string) => `${mil(n)} ${n === 1 ? una : varias}`;
const porcentaje = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** "3 días y 4 horas" */
export function tiempo(ms: number): string {
  const horas = Math.floor(ms / 3_600_000), d = Math.floor(horas / 24), h = horas % 24;
  if (horas < 1) return "Menos de una hora";
  return [...(d ? [cuantas(d, "día", "días")] : []), ...(h ? [cuantas(h, "hora", "horas")] : [])].join(" y ");
}

const F1 = "/admin/seleccion/fase-1", F2 = "/admin/seleccion/fase-2";
const recibe = (f: FasePais) => f === "abierta" || f === "prorroga";

export function armarInicio(d: DatosInicio): VistaInicio {
  const { ahora, fase1: f1, fase2: f2 } = d, fases = d.fases.filter((f) => f.activa);
  const c1 = f1.confirmada !== "no", c2 = f2 !== null && f2.confirmada !== "no", todos = d.paises.length === 4;

  // ---------- Cifras por ciudad ----------
  const L = d.lugares.map((l) => ({
    ...l, inscritas: d.inscritos[l.id] ?? 0, participan: f1.lugares[l.id]?.total ?? 0, pasan1: f1.lugares[l.id]?.pasan ?? 0, completas: f2?.lugares[l.id]?.completos ?? 0, pasan2: f2?.lugares[l.id]?.pasan ?? 0,
  }));
  type Linea = (typeof L)[number];
  const total = (k: "inscritas" | "participan" | "pasan1" | "completas" | "pasan2") => suma(L.map((l) => l[k]));
  const N = total("inscritas");

  // ---------- En qué fase va ----------
  const hecha = (f: Fase) => (f.id === FASE_1 ? c1 : f.id === FASE_2 ? c2 : estadoFase(f, ahora) === "terminada");
  const empezo = (f: Fase) => ["en_curso", "terminada"].includes(estadoFase(f, ahora));
  const pendiente = fases.findIndex((f) => !hecha(f));
  // Si la que sigue no ha empezado, se muestra la anterior ya terminada. -1: inscripciones.
  const k = pendiente < 0 ? fases.length - 1 : empezo(fases[pendiente]!) ? pendiente : pendiente - 1;
  const actual = k >= 0 ? fases[k]! : null;
  const i2 = fases.findIndex((f) => f.id === FASE_2);
  /** Cuántas personas llegaron a la fase. null: todavía no se sabe. */
  const llegaron = (i: number): number | null => (fases[i]?.id === FASE_1 ? N : i === i2 ? (c1 ? total("pasan1") : null) : i === i2 + 1 ? (c2 ? total("pasan2") : null) : null);

  const abiertos = d.programacion.filter((p) => recibe(p.fase));
  const fechasDe = (campo: "abre" | "cierra") => d.programacion.flatMap(({ pais, programacion: p }) => (p[campo] ? [{ pais, local: p[campo]!, en: campo === "abre" ? instante(p.abre!, pais) : limite(p.cierra!, pais) }] : [])).sort((a, b) => a.en - b.en);
  const primera = fechasDe("abre")[0], ultima = fechasDe("cierra").at(-1), sinCierre = abiertos.filter((p) => !p.programacion.cierra);

  function faseActual(): VistaInicio["actual"] {
    const donde = todos ? "" : " en tus países";
    if (!actual) {
      const pausados = d.programacion.some((p) => p.fase === "pausada"), porAbrir = d.programacion.some((p) => p.fase === "programada" || p.fase === "pronto");
      const estado = abiertos.length ? { texto: "En curso", color: "info" as const } : pausados ? { texto: "En pausa", color: "alerta" as const } : porAbrir ? { texto: "Sin empezar", color: "no" as const } : { texto: "Terminaron", color: "ok" as const };
      const falta = ultima && ultima.en > ahora ? tiempo(ultima.en - ahora) : "";
      return {
        nombre: !abiertos.length && porAbrir && !N ? "Las inscripciones todavía no abren" : "Inscripciones", estado,
        desde: primera ? diaDe(primera.local) : "Sin fecha", desdeNota: abiertos.length ? `${abiertos.length === 1 ? "Abierto" : "Abiertos"}: ${listaPaises(abiertos.map((p) => p.pais))}` : primera ? NOMBRE_PAIS[primera.pais] : "",
        hasta: sinCierre.length || !ultima ? "Sin fecha de cierre" : fechaHora(ultima.local), hastaNota: sinCierre.length ? listaPaises(sinCierre.map((p) => p.pais)) : falta ? `Quedan ${falta}` : "",
        personas: N, personasDe: N === 1 ? "persona inscrita" : "personas inscritas", personasNota: todos ? "En los cuatro países" : d.paises.length ? `En ${listaPaises(d.paises)}` : "",
      };
    }
    const plazo = plazoFase(actual), vencio = plazo !== null && ahora >= plazo.cierraEn, propia = actual.id === FASE_1 || actual.id === FASE_2, n = llegaron(k);
    const estado = hecha(actual) ? { texto: propia ? "Confirmada" : "Terminada", color: "ok" as const }
      : (actual.id === FASE_1 && f1.simulada && !f1.abiertos.length) || (vencio && actual.id === FASE_2) ? { texto: "Falta confirmar", color: "alerta" as const }
        : vencio ? { texto: "Terminó el plazo", color: "alerta" as const } : { texto: "En curso", color: "info" as const };
    return {
      nombre: actual.nombre, estado, desde: diaDe(`${actual.inicio}T00:00`), desdeNota: "Hora de Bogotá", hasta: fechaHora(`${actual.fin}T23:59`), hastaNota: vencio ? "El plazo ya pasó" : `Quedan ${tiempo(plazo!.cierraEn - ahora)}`,
      personas: n ?? N, personasDe: n === null ? "personas inscritas" : n === 1 ? "persona en esta fase" : "personas en esta fase",
      personasNota: n === null ? "Quiénes siguen, por definir" : actual.id === FASE_1 ? (todos ? "En los cuatro países" : `En ${listaPaises(d.paises)}`) : `De ${cuantas(N, "inscrita", "inscritas")}${donde}`,
    };
  }

  // ---------- Recorrido ----------
  const salen = (n: number) => (n > 0 ? `${mil(n)} ${n === 1 ? "no pasó" : "no pasaron"}` : "");
  const recorrido: Etapa[] = [
    {
      id: "inscripciones", nombre: "Inscripciones", personas: N, nota: "",
      fechas: primera || ultima ? [primera ? diaCorto(primera.local) : "Sin fecha", ultima && !sinCierre.length ? diaCorto(ultima.local) : "sin cierre"].join(" – ") : "Sin fechas",
      estado: k < 0 ? "actual" : abiertos.length ? "abierta" : "hecha",
    },
    ...fases.map((f, i): Etapa => {
      const lista = hecha(f) && i <= k, es = i === k && !lista;
      const nota = f.id === FASE_1 ? (c1 ? salen(total("participan") - total("pasan1")) : f1.simulada && i <= k ? `Pasarían ${mil(total("pasan1"))}` : "")
        : f.id === FASE_2 ? (c2 ? salen(total("pasan1") - total("pasan2")) : es ? `${mil(total("completas"))} ya ${total("completas") === 1 ? "completó" : "completaron"}` : "") : "";
      return { id: f.id, nombre: f.nombre.split(":")[0]!.trim(), fechas: rango(f).replace(/ \d{4}$/, ""), estado: lista ? "hecha" : es ? "actual" : "luego", personas: i <= k || i === i2 || i === i2 + 1 ? llegaron(i) : null, nota };
    }),
  ];

  // ---------- Por hacer ----------
  const T: Tarea[] = [];
  const pone = (id: string, tono: Tarea["tono"], titulo: string, detalle: string, href: string, boton: string) => T.push({ id, tono, titulo, detalle, href, boton });
  const enF1 = actual?.id === FASE_1 && !c1, enF2 = actual?.id === FASE_2 && !c2, plazo2 = i2 >= 0 ? plazoFase(fases[i2]!) : null, vencio2 = plazo2 !== null && ahora >= plazo2.cierraEn;
  const correosFallidos = d.puede.correos ? d.correos.fallidos : 0, accesosFallidos = d.puede.accesos && !c2 ? (f2?.correosFallidos ?? 0) : 0;
  if (d.puede.fase1 && todos && f1.confirmada === "a_medias") pone("terminar1", "mal", "Terminar de confirmar la fase 1", "Se cortó a la mitad. Al repetirla no se duplica a nadie.", `${F1}?paso=3`, "Terminar");
  if (d.puede.fase2 && todos && f2?.confirmada === "a_medias") pone("terminar2", "mal", "Terminar de confirmar la fase 2", "Se cortó a la mitad. Al repetirla no se duplica a nadie.", `${F2}?vista=resultado`, "Terminar");
  if (correosFallidos) pone("correos", "mal", `Revisar ${cuantas(correosFallidos, "correo que no salió", "correos que no salieron")}`, "Son confirmaciones de la inscripción. Corrige la dirección en la ficha y envíalas otra vez.", "/admin/inscritos?correo=fallido", "Ver personas");
  if (accesosFallidos) pone("accesos-fallidos", "mal", `Revisar ${cuantas(accesosFallidos, "acceso que no salió", "accesos que no salieron")}`, "Esas personas no recibieron cómo entrar a la prueba.", `${F2}?vista=accesos&envio=fallido`, "Ver personas");
  if (d.puede.fase1 && enF1) {
    if (!f1.simulada) pone("simular1", "alerta", "Simular la fase 1", "La fase ya empezó y todavía no se sabe quiénes pasarían.", F1, "Ir a la fase 1");
    else if (f1.vieja) pone("simular1", "alerta", "Simular otra vez la fase 1", "Algo cambió desde la última simulación.", `${F1}?paso=2`, "Ir a la simulación");
    else if (todos && !f1.abiertos.length) pone("confirmar1", "alerta", "Confirmar la fase 1", `Con la última simulación pasarían ${mil(total("pasan1"))} de ${cuantas(total("participan"), "persona", "personas")}.`, `${F1}?paso=3`, "Revisar y confirmar");
  }
  if (d.puede.accesos && f2 && !c2 && !vencio2) {
    if (f2.sinAcceso) pone("sin-acceso", "alerta", `Crear el acceso de ${cuantas(f2.sinAcceso, "persona", "personas")}`, "Pasaron la fase 1 y todavía no pueden hacer la prueba.", `${F2}?vista=accesos&acceso=sin`, "Ver personas");
    if (f2.porEnviar) pone("por-enviar", "alerta", `Enviar el acceso a ${cuantas(f2.porEnviar, "persona", "personas")}`, "Ya tienen usuario y contraseña, pero no han recibido el correo.", `${F2}?vista=accesos&envio=por`, "Ver personas");
  }
  if (d.puede.fase2 && f2 && !c2) {
    if (f2.porRevisar) pone("revisar", "alerta", `Revisar las respuestas de ${cuantas(f2.porRevisar, "persona", "personas")}`, "Falta decir si cumplen o no cumplen.", `${F2}?vista=preguntas&valor=por`, "Revisar");
    if (enF2 && vencio2) {
      if (!f2.simulada) pone("simular2", "alerta", "Simular la fase 2", f2.sinRegla ? "El plazo terminó. Primero define quiénes pasan." : "El plazo terminó y todavía no se sabe quiénes pasarían.", `${F2}?vista=simulacion`, "Ir a la simulación");
      else if (f2.vieja) pone("simular2", "alerta", "Simular otra vez la fase 2", "Algo cambió desde la última simulación.", `${F2}?vista=simulacion`, "Ir a la simulación");
      else if (todos && !f2.porRevisar) pone("confirmar2", "alerta", "Confirmar la fase 2", `El plazo terminó. Con la última simulación pasarían ${mil(total("pasan2"))} de ${cuantas(total("pasan1"), "persona", "personas")}.`, `${F2}?vista=resultado`, "Revisar y confirmar");
    }
  }
  if (d.puede.paises && !c1) {
    for (const p of sinCierre) pone(`cierre-${p.pais}`, "alerta", `Poner fecha de cierre a ${NOMBRE_PAIS[p.pais]}`, "Está abierto y no se cierra solo.", "/admin/paises", "Poner fecha");
  }
  if (d.puede.duplicados && d.duplicados && !c1) pone("duplicados", "alerta", `Revisar ${cuantas(d.duplicados, "posible duplicado", "posibles duplicados")}`, "Decide si son la misma persona.", "/admin/duplicados?revision=por_revisar", "Revisar");
  // Quien solo consulta acompaña a las personas de sus países.
  if (!d.puede.fase2 && enF2 && !vencio2 && f2) for (const pais of d.paises) {
    const n = f2.faltanDos[pais] ?? 0;
    if (n) pone(`acompanar-${pais}`, "alerta", `Acompañar a ${cuantas(n, "persona", "personas")} de ${NOMBRE_PAIS[pais]}`, `Les faltan la prueba y las preguntas. El plazo termina el ${diaDe(`${fases[i2]!.fin}T00:00`)}.`, `${F2}?vista=seguimiento&avance=dos&pais=${pais}`, "Ver personas");
  }
  const pronto = d.programacion.filter((p) => p.fase === "pronto");
  if (d.puede.paises && pronto.length && k < 0) pone("pronto", "info", `Programar la apertura de ${listaPaises(pronto.map((p) => p.pais))}`, `${pronto.length === 1 ? "Está" : "Están"} en «Muy pronto»: así no ${pronto.length === 1 ? "abre solo" : "abren solos"}.`, "/admin/paises", "Poner fecha");
  const ORDEN = { mal: 0, alerta: 1, info: 2 };
  T.sort((a, b) => ORDEN[a.tono] - ORDEN[b.tono]);

  // ---------- Avance por ciudad ----------
  function ciudades(): VistaInicio["ciudades"] {
    if (!N) return null;
    const modo = c2 ? 3 : c1 ? 2 : enF1 && f1.simulada ? 1 : 0;
    const M = ([
      { explica: "Cuántas personas se han inscrito en cada ciudad.", columnas: ["Inscritas"], parte: "Parte del total", cifras: (l: Linea) => [l.inscritas] },
      { explica: "Cuántas personas pasarían la fase 1 con la última simulación.", columnas: ["Inscritas", "Pasarían la fase 1"], parte: "Parte que pasaría", cifras: (l: Linea) => [l.inscritas, l.pasan1] },
      { explica: "Cuántas personas ya hicieron la prueba y respondieron las preguntas.", columnas: ["Inscritas", "Pasaron la fase 1", "Completaron la fase 2"], parte: "Avance", cifras: (l: Linea) => [l.inscritas, l.pasan1, l.completas] },
      { explica: "Cuántas personas siguen, de todas las que se inscribieron.", columnas: ["Inscritas", "Pasaron la fase 1", "Pasaron la fase 2"], parte: "Siguen en el proceso", cifras: (l: Linea) => [l.inscritas, l.pasan1, l.pasan2] },
    ] as const)[modo]!;
    const parte = (c: number[]) => (modo === 0 ? porcentaje(c[0]!, N) : modo === 2 ? porcentaje(c[2]!, c[1]!) : porcentaje(c.at(-1)!, c[0]!));
    const href = (l: Linea) => {
      const lugar = `pais=${l.pais}&ciudad=${encodeURIComponent(l.id)}`;
      if (modo === 0) return l.id.endsWith("|otra") ? null : `/admin/inscritos?pais=${l.pais}&sede=${l.id.split("|")[1]}`;
      return modo === 1 ? `${F1}?paso=3&${lugar}` : `${F2}?vista=${modo === 2 ? "seguimiento" : "resultado"}&${lugar}`;
    };
    const con = L.filter((l) => l.inscritas), sumas = M.columnas.map((_, i) => suma(L.map((l) => M.cifras(l)[i]!)));
    return {
      explica: M.explica, columnas: [...M.columnas], parte: M.parte,
      filas: con.map((l) => { const c = M.cifras(l); return { id: l.id, nombre: l.nombre, pais: NOMBRE_PAIS[l.pais], href: href(l), cifras: c, parte: parte(c) }; }),
      total: { nombre: todos ? "Total" : "Total de tus países", cifras: sumas, parte: parte(sumas) },
      vacias: L.filter((l) => !l.inscritas && !l.id.endsWith("|otra")).map((l) => l.nombre),
    };
  }

  // ---------- Países y correos ----------
  const detallePais = (pais: PaisSlug, fase: FasePais, p: Programacion): string => {
    const dia = (local: string) => diaCorto(local);
    if (fase === "programada") return p.abre ? `Abre el ${dia(p.abre)}` : "Sin fecha de apertura";
    if (fase === "abierta") return p.cierra ? `Cierra el ${dia(p.cierra)}` : "Sin fecha de cierre";
    if (fase === "prorroga") return `Prórroga hasta el ${dia(p.prorroga ?? aLocal(ahora, pais))}`;
    if (fase === "cerrada") return p.cierra ? `Cerró el ${dia(p.cierra)}` : "";
    return fase === "pronto" ? "No abre solo" : "Nadie puede enviar por ahora";
  };
  const filasCorreo = [
    { nombre: "Confirmación de la inscripción", detalle: "Se puede enviar otra vez desde la ficha", cuantos: d.correos.fallidos, href: "/admin/inscritos?correo=fallido" },
    { nombre: "Acceso a la prueba de la fase 2", detalle: "Se puede enviar otra vez desde Accesos", cuantos: f2?.correosFallidos ?? 0, href: `${F2}?vista=accesos&envio=fallido` },
  ].filter((f) => f.cuantos);

  return {
    actual: faseActual(), recorrido, tareas: T, ciudades: ciudades(),
    paises: d.programacion.filter((p) => d.paises.includes(p.pais)).map((p) => ({ pais: p.pais, fase: p.fase, detalle: detallePais(p.pais, p.fase, p.programacion), inscritos: suma(L.filter((l) => l.pais === p.pais).map((l) => l.inscritas)) })),
    correos: { total: suma(filasCorreo.map((f) => f.cuantos)), filas: filasCorreo, pendientes: d.correos.pendientes },
  };
}
