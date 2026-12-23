"use client";

// Formulario de inscripción 2027: UN solo componente para los 4 países. Dibuja la definición que recibe
// (paises/<pais>.ts) y no tiene condicionales por país: lo que cambia está en la definición.
// Valida cada paso con el MISMO validador que el servidor (schema.ts), guarda el avance en el dispositivo (borrador.ts:
// 7 días, sin datos sociodemográficos; al volver ofrece «Continuar donde quedé»), envía
// una sola vez (botón bloqueado + clave de idempotencia) y, si el servidor o la conexión fallan, conserva lo
// escrito y ofrece reintentar. Se dibuja solo en el navegador (FormularioCliente.tsx) para leer el avance al iniciar.
import { AnimatePresence, m } from "framer-motion";
import { useMovimientoReducido } from "@/shared/ui/usarMovimientoReducido";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ZONA_PAIS } from "@/shared/config/calendario";
import { TELEFONOS, type PaisSlug } from "@/shared/config/paises";
import { CONTACTO } from "@/shared/config/sitio";
import { CAMPO_TRAMPA } from "@/shared/security/antibots";
import { POLITICA_OFICIAL } from "@/shared/config/legal";
import Bandera from "@/shared/ui/Bandera";
import { CampoTelefono, CampoTexto, CasillaAcepta, GrupoOpciones, MensajeError } from "@/shared/ui/Campos";
import Icono from "@/shared/ui/Icono";
import { DURACION, curva, variantesPaso } from "@/shared/ui/movimiento";
import { sugerenciaCorreo } from "@/shared/validation/correo";
import { mismoNombre } from "@/shared/validation/textos";
import { hoyIso } from "@/shared/validation/fechas";
import { medir, type TipoErrorEnvio } from "@/shared/medicion/eventos";
import {
  RUTA_API, RUTA_PLAZO, RUTA_YA_INSCRITA, type CuerpoPlazo, type CuerpoYaInscrita, type RespuestaError, type RespuestaExito, type RespuestaPlazo, type RespuestaYaInscrita,
  type SobreEnvio,
} from "../api";
import { borrarAvance, borrarPase, enUsoEnEstaPestana, guardarAvance, guardarPase, leerAvance, leerPase, marcarEnUso, nuevoIdBorrador, type Avance } from "../borrador";
import { borrarRetorno, marcarRetorno, PARAM_CONTINUAR } from "@/shared/navegacion/retorno";
import PanelDocumento from "@/shared/ui/PanelDocumento";
import DialogoConfirmar from "@/shared/ui/DialogoConfirmar";
import { listaPasos, muestraAvisoDatos, pasoParaRetomar } from "../retomar";
import { IU } from "../config/interfaz";
import { plantilla, txt } from "../config/textos";
import type { DefinicionPais, TextoTrato } from "../config/tipos";
import { preguntaDe, textoRespuesta } from "../mostrar";
import { esOpcional, opcionesDe } from "../opciones";
import {
  camposVisibles, documentoAlEscribir, edadDe, erroresDelPaso, esMenor, MAX_TEXTO_EXTRA, primerPasoConErrores, revisarBorrador, sedeDeCiudad,
  type Borrador, type Errores,
} from "../schema";
import BotonPreferencias from "@/shared/medicion/BotonPreferencias";
import { idSesion, seguir } from "../seguimiento/cliente";
import { RUTA_BORRADOR, RUTA_RETOMAR, type CuerpoBorrador, type DatosRetomar } from "../borradores/contrato";
import type { CuerpoSeguimiento } from "../seguimiento/contrato";
import PasoCiudad from "./PasoCiudad";
import PasoInicio from "./PasoInicio";
import YaInscrita from "./YaInscrita";
import PieInicio from "./PieInicio";
import Turnstile, { type ControlTurnstile } from "./Turnstile";

type Props = { def: DefinicionPais; anio: string; claveTurnstile?: string; rutaLanding: string; paisMed: string; etapa: string };
type Pantalla = "formulario" | "ok" | "duplicado" | "cerradas";

/** UTM y fbclid con los que llegó la visita, y desde dónde abrió el formulario (viajan en la dirección). */
const ORIGEN = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id", "fbclid", "origen", "ubicacion"] as const;
function leerOrigen(): NonNullable<SobreEnvio["origen"]> {
  const p = new URLSearchParams(window.location.search);
  const origen: Record<string, string> = {};
  for (const k of ORIGEN) {
    const v = p.get(k);
    if (v) origen[k] = v.slice(0, k === "fbclid" ? 300 : k === "origen" || k === "ubicacion" ? 40 : 100);
  }
  return origen;
}

/** Cómo se dibuja cada pregunta de opciones. Lo que no está aquí es un campo de texto. */
const FORMA: Record<string, "lista" | "rejilla" | "segmentos"> = {
  tipoDocumento: "rejilla", acudienteRelacion: "segmentos", grado: "lista", internet: "segmentos", computadora: "lista",
  autonomia: "lista", horas: "rejilla", ocupacion: "rejilla", emprendimiento: "lista", laboral: "lista", otrasPostulaciones: "lista", aplicoAntes: "segmentos",
  seleccionadoAntes: "segmentos", genero: "rejilla", poblaciones: "rejilla", ingresos: "lista", talla: "segmentos", vivienda: "rejilla", estrato: "segmentos",
  nucleo: "segmentos", elementos: "rejilla", servicios: "rejilla", conocimiento: "segmentos", ingles: "rejilla", canal: "rejilla",
};
const VARIAS = new Set(["ocupacion", "poblaciones", "elementos", "servicios"]);
const EXCLUYENTES = ["ninguna", "prefiero_no"];
const AUTOCOMPLETAR: Record<string, string> = { nombres: "given-name", apellidos: "family-name", direccion: "street-address", ciudad: "address-level2", ciudadOtra: "address-level2", correo: "email", whatsapp: "tel-national" };
const MAXIMO: Record<string, number> = { direccion: 160, nombres: 80, apellidos: 80, institucion: 120, anioEgreso: 4, promedio: 5, lenguajes: 120, embajador: 120 };

/** ¿Hay algo escrito? (un formulario vacío no se guarda: al volver no habría nada que retomar). */
const hayAlgo = (d: Borrador) => Object.values(d as Record<string, unknown>).some((v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== "" && v !== false));

/** Preguntas agregadas en el panel que, como los demás datos sociodemográficos, no se guardan en el dispositivo. */
const extrasSensibles = (def: DefinicionPais) => Object.entries(def.extras ?? {}).filter(([, q]) => q.sensible).map(([id]) => id);

/** Al abrir: ¿hay avance en el dispositivo y se retoma solo (misma pestaña o ?continuar=1) o se pregunta? */
function arrancar(pais: DefinicionPais["pais"]): { local: Avance | null; restaurar: boolean; preguntar: boolean } {
  const local = leerAvance(pais);
  const q = new URLSearchParams(window.location.search);
  // Con el enlace del recordatorio decide la respuesta del servidor (ver el efecto de ?retomar).
  if (!local || q.get("retomar")) return { local, restaurar: false, preguntar: false };
  const restaurar = q.get(PARAM_CONTINUAR) === "1" || enUsoEnEstaPestana(pais, local.id);
  return { local, restaurar, preguntar: !restaurar };
}

const ESPERA_GUARDADO_MS = 500;
/** Cada cuánto se vuelve a preguntar por el plazo mientras avanza (una pestaña puede quedar abierta al cierre). */
const REVISAR_PLAZO_MS = 10 * 60_000;

/** "16 de febrero a las 6:00 a. m." en la hora del país. */
const fechaPlazo = (iso: string, pais: PaisSlug) =>
  new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: ZONA_PAIS[pais] }).format(new Date(iso));

export default function Formulario({ def, anio, claveTurnstile, rutaLanding, paisMed, etapa }: Props) {
  const { config: cfg, pais } = def;
  const tr = cfg.trato;
  const t = useCallback((x: TextoTrato) => txt(x, tr), [tr]);
  const reducir = useMovimientoReducido();

  // Estado inicial: avance guardado (si hay) y datos de la visita. Solo corre en el navegador.
  // Al montarse, oculta la página de espera del HTML (antes de pintar: sin salto de diseño).
  useLayoutEffect(() => {
    document.documentElement.classList.add("f-listo");
    return () => document.documentElement.classList.remove("f-listo");
  }, []);

  const [hoy] = useState(() => hoyIso());
  const [arranque] = useState(() => arrancar(pais));
  const inicial = arranque.restaurar ? arranque.local : null;
  const [idBorrador, setIdBorrador] = useState(() => arranque.local?.id ?? nuevoIdBorrador());
  const [datos, setDatos] = useState<Borrador>(() => inicial?.datos ?? {});
  const [pasoId, setPasoId] = useState<string>(() => (inicial ? pasoParaRetomar(def, inicial.datos, inicial.paso, hoy) : def.pasos[0]!.id));
  // «Tenés una inscripción sin terminar»: hasta que elige, no se guarda nada (no pisa el avance guardado).
  const [pregunta, setPregunta] = useState(arranque.preguntar);
  const [confirmando, setConfirmando] = useState(false);
  const [iniciadoEn] = useState(() => Date.now());
  const [origen] = useState(leerOrigen);
  // Seguimiento propio (anónimo, sin cookies): identificador de esta visita en sessionStorage.
  const [sesion] = useState(idSesion);
  // Retomar desde el enlace del recordatorio (?retomar=<token firmado>): precarga los datos de contacto.
  const [retomada, setRetomada] = useState<"no" | "ok" | "vencido">("no");
  const seguirF = useCallback(
    (e: Pick<CuerpoSeguimiento, "evento" | "paso" | "numero" | "campos" | "sede">) => seguir({ ...e, sesion, pais, origen }),
    [sesion, pais, origen],
  );
  const [idempotencia, setIdempotencia] = useState(() => crypto.randomUUID());
  const [trampa, setTrampa] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [pantalla, setPantalla] = useState<Pantalla>("formulario");
  // Permiso del servidor para pedir el enlace que muestra la inscripción que ya existe.
  const [permiso, setPermiso] = useState<string | undefined>();
  const [comprobando, setComprobando] = useState(false);
  const [exito, setExito] = useState<RespuestaExito | null>(null);
  const [copiado, setCopiado] = useState<"" | "radicado" | "enlace">("");
  const turnstile = useRef<ControlTurnstile>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const enfocarError = useRef(false);
  const primeraVez = useRef(true);
  const irA = (id: string) => {
    setAviso(null);
    setFallo(false);
    setErrores({});
    setPasoId(id);
  };

  // Pasos: los de la definición (el del adulto responsable solo para menores) + resumen + autorización.
  const pasos = listaPasos(def, datos, hoy);
  const casillas = pasos[pasos.length - 1]!.campos;
  const indice = Math.max(0, pasos.findIndex((p) => p.id === pasoId));
  const paso = pasos[indice]!;
  // Paso 1 rediseñado (solo los países con `inicio`): bienvenida, ciudades destacadas, sin panel lateral y con pie propio.
  const inicio = def.inicio;
  const p1 = !!inicio && paso.id === "ubicacion";
  // "Sobre el programa" abre la landing en otra pestaña con las mismas UTM con las que llegó.
  const [rutaSobre] = useState(() => {
    if (typeof window === "undefined") return rutaLanding;
    const actual = new URLSearchParams(window.location.search);
    const utm = new URLSearchParams();
    for (const [k, v] of actual) if (k.startsWith("utm_") && v) utm.set(k, v);
    const q = utm.toString();
    return q ? `${rutaLanding}?${q}` : rutaLanding;
  });
  const visibles = camposVisibles(def, datos, hoy, 2);
  const ultimo = indice === pasos.length - 1;
  const menor = esMenor(def, datos, hoy);
  // Sede para Meta, GA4, el seguimiento y el borrador: la que corresponde a la ciudad elegida (la misma regla que la
  // inscripción; nunca un texto escrito por la persona). Sin ciudad todavía, no hay sede.
  const sedeElegida = (datos as { sede?: string }).sede;
  const sedeMedida = sedeDeCiudad(def, (datos as { ciudad?: string }).ciudad) ?? (cfg.sedes.some((s) => s.id === sedeElegida) ? sedeElegida : undefined);

  // ---------- Medición (plan de medición; solo país, paso y nombre de campo, nunca respuestas) ----------
  const pasoMedido = { paso_numero: indice + 1, paso_nombre: paso.id, pais: paisMed };
  const ultimoPaso = useRef(paso.id);
  const enFormulario = useRef(true);
  useEffect(() => {
    ultimoPaso.current = paso.id;
    enFormulario.current = pantalla === "formulario";
  });
  // Al abrir el formulario: de dónde viene (la landing lo manda en la dirección).
  useEffect(() => {
    medir("inscripcion_abierta", { pais: paisMed, origen: origen.origen, ubicacion: origen.ubicacion });
    seguirF({ evento: "abierto" });
    // Vuelve con su avance (recargó, volvió de /privacidad o tocó «Volver a mi inscripción»).
    if (inicial) {
      medir("inscripcion_retomada", { pais: paisMed, paso_nombre: inicial.paso });
      seguirF({ evento: "retomada", paso: inicial.paso });
    }
    // ?continuar=1 ya cumplió: se quita de la dirección.
    const url = new URL(window.location.href);
    if (url.searchParams.has(PARAM_CONTINUAR)) {
      url.searchParams.delete(PARAM_CONTINUAR);
      window.history.replaceState(null, "", url.toString());
    }
    // Abandono: complemento del embudo paso_visto → paso_completado (pagehide también cubre el celular).
    const alSalir = () => {
      if (enFormulario.current) medir("inscripcion_abandonada", { ultimo_paso: ultimoPaso.current, pais: paisMed });
    };
    window.addEventListener("pagehide", alSalir);
    return () => window.removeEventListener("pagehide", alSalir);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez al abrir el formulario
  }, [paisMed, origen]);
  // Cada paso que se muestra (también el que se retoma desde el borrador).
  useEffect(() => {
    if (pantalla !== "formulario") return;
    medir("paso_visto", { paso_numero: indice + 1, paso_nombre: pasoId, pais: paisMed });
    seguirF({ evento: "paso_visto", paso: pasoId, numero: indice + 1 });
  }, [pasoId, pantalla, indice, paisMed, seguirF]);
  // Plazo: al abrir y, si pasó un rato, al cambiar de paso. Con la convocatoria abierta guarda el pase de inicio; si ya
  // cerró, avisa hasta cuándo puede enviar o muestra «cerradas». Si la consulta falla, el formulario sigue igual: el
  // servidor vuelve a decidir al enviar.
  const [prorrogaHasta, setProrrogaHasta] = useState<string | null>(null);
  const plazoRevisado = useRef(0);
  const revisarPlazo = useCallback(async () => {
    plazoRevisado.current = Date.now();
    try {
      const cuerpo: CuerpoPlazo = { pais, pase: leerPase(pais), sesion };
      const r = await fetch(RUTA_PLAZO, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
      if (!r.ok) throw new Error("plazo");
      const p = (await r.json()) as RespuestaPlazo;
      if (p.fase === "abierta") guardarPase(pais, p.pase);
      setProrrogaHasta(p.fase === "prorroga" ? p.hasta : null);
      if (p.fase === "cerrada") setPantalla((actual) => (actual === "formulario" ? "cerradas" : actual));
    } catch {
      plazoRevisado.current = 0; // se intenta otra vez en el siguiente paso
    }
  }, [pais, sesion]);
  useEffect(() => {
    if (pantalla !== "formulario" || Date.now() - plazoRevisado.current < REVISAR_PLAZO_MS) return;
    // Con el enlace del recordatorio se espera su respuesta, que trae el pase (ver el efecto de ?retomar).
    if (primeraVez.current && new URLSearchParams(window.location.search).get("retomar")) return;
    void revisarPlazo();
  }, [pasoId, pantalla, revisarPlazo]);
  const errorEnvio = (tipo: TipoErrorEnvio) => medir("error_envio", { tipo, pais: paisMed });

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("retomar");
    if (!token) return;
    // Se quita de la dirección: recargar la página no vuelve a pedirlo.
    const url = new URL(window.location.href);
    url.searchParams.delete("retomar");
    window.history.replaceState(null, "", url.toString());
    void (async () => {
      try {
        const r = await fetch(RUTA_RETOMAR, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, pais }) });
        if (!r.ok) {
          setPregunta(!!arranque.local);
          return setRetomada("vencido");
        }
        const { datos: d } = (await r.json()) as { datos: DatosRetomar };
        if (d.pase) guardarPase(pais, d.pase);
        medir("inscripcion_retomada", { pais: paisMed, paso_nombre: "enlace" });
        seguirF({ evento: "retomada", paso: "enlace" });
        // Si este dispositivo tiene el avance de esa inscripción, se restaura completo y va al último paso alcanzado.
        const local = arranque.local;
        // El correo solo no alcanza: dos hermanos pueden usar el mismo correo y el mismo dispositivo.
        const l = (local?.datos ?? {}) as { correo?: string; nombres?: string; apellidos?: string };
        const esSuyo = String(l.correo ?? "").trim().toLowerCase() === d.correo && mismoNombre(`${l.nombres ?? ""} ${l.apellidos ?? ""}`, `${d.nombres} ${d.apellidos}`);
        if (local && (local.id === d.local || esSuyo)) {
          setIdBorrador(local.id);
          setDatos(local.datos);
          irA(pasoParaRetomar(def, local.datos, local.paso ?? d.ultimoPaso, hoy));
          return;
        }
        // Si no, se precargan los datos de contacto (el resto se vuelve a llenar) y se sigue con el mismo borrador.
        setIdBorrador(d.local ?? nuevoIdBorrador());
        setDatos((actual) => ({ ...actual, nombres: d.nombres, apellidos: d.apellidos, correo: d.correo, ...(d.whatsapp ? { whatsapp: d.whatsapp } : {}), ...(d.sede ? { sede: d.sede } : {}) }) as Borrador);
        setRetomada("ok");
      } catch {
        setPregunta(!!arranque.local);
        setRetomada("vencido");
      } finally {
        void revisarPlazo();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez al abrir el formulario
  }, []);

  // Borrador de inscripción: desde que completó Datos personales, cada paso nuevo actualiza el último paso y la
  // fecha (solo datos de contacto: nombres, apellidos, correo y WhatsApp).
  const iPersonales = pasos.findIndex((p) => p.id === "personales");
  const correoBorrador = (datos as { correo?: string }).correo;
  useEffect(() => {
    if (pantalla !== "formulario" || iPersonales < 0 || indice <= iPersonales || !correoBorrador) return;
    const d = datos as { nombres?: string; apellidos?: string; whatsapp?: string };
    const cuerpo: CuerpoBorrador = {
      pais, correo: correoBorrador, nombres: d.nombres, apellidos: d.apellidos, whatsapp: d.whatsapp, sede: sedeMedida, paso: pasoId, local: idBorrador,
      origen: { utm_source: origen.utm_source, utm_medium: origen.utm_medium, utm_campaign: origen.utm_campaign, utm_content: origen.utm_content, utm_term: origen.utm_term, utm_id: origen.utm_id },
    };
    void fetch(RUTA_BORRADOR, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), keepalive: true }).catch(() => {});
    // Solo cuando cambia de paso (no con cada tecla).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasoId, pantalla]);

  /** «Continuar mi inscripción»: va al primer paso que falta completar. */
  const continuarRetomada = () => {
    const r = revisarBorrador(def, datos, hoy, 2);
    const p = primerPasoConErrores(r.errores, pasos);
    setRetomada("no");
    irA(p?.id ?? pasos[pasos.length - 1]!.id);
  };

  // Avance en el dispositivo: al cambiar de paso se guarda de inmediato; mientras se escribe, con una pequeña espera
  // (debounce). También al salir de la página. Nada hasta que haya algo escrito, ni mientras se pregunta si retomar.
  const guardarAhora = useRef<() => void>(() => {});
  useEffect(() => {
    guardarAhora.current = () => {
      if (pantalla !== "formulario" || pregunta || !hayAlgo(datos)) return;
      guardarAvance(pais, { id: idBorrador, datos, paso: pasoId, sensibles: extrasSensibles(def) });
      marcarEnUso(pais, idBorrador);
      marcarRetorno(window.location.pathname);
    };
  });
  useEffect(() => {
    guardarAhora.current();
  }, [pasoId, pantalla, pregunta, idBorrador]);
  useEffect(() => {
    const espera = window.setTimeout(() => guardarAhora.current(), ESPERA_GUARDADO_MS);
    return () => window.clearTimeout(espera);
  }, [datos]);
  useEffect(() => {
    const alSalir = () => guardarAhora.current();
    window.addEventListener("pagehide", alSalir);
    return () => window.removeEventListener("pagehide", alSalir);
  }, []);

  /** «Continuar donde quedé»: todo precargado, en el último paso (o el primero que falte). */
  const continuarAvance = () => {
    const local = arranque.local;
    setPregunta(false);
    if (!local) return;
    setIdBorrador(local.id);
    setDatos(local.datos);
    irA(pasoParaRetomar(def, local.datos, local.paso, hoy));
    medir("inscripcion_retomada", { pais: paisMed, paso_nombre: local.paso });
    seguirF({ evento: "retomada", paso: local.paso });
  };
  /** «Empezar de nuevo»: borra el avance de este dispositivo y vuelve al paso 1 vacío. Solo se llama al confirmar en
   *  el diálogo «¿Empezar de nuevo?». */
  const empezarDeNuevo = () => {
    setConfirmando(false);
    borrarAvance(pais);
    borrarRetorno();
    setIdBorrador(nuevoIdBorrador());
    setPregunta(false);
    setRetomada("no");
    setDatos({});
    irA(pasos[0]!.id);
  };

  // Al cambiar de paso: arriba y foco en el título (el lector de pantalla anuncia el paso nuevo).
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: reducir ? "auto" : "smooth" });
    titulo.current?.focus({ preventScroll: true });
  }, [pasoId, pantalla, reducir]);

  // Tras mostrar errores: foco en el primer campo con error.
  useEffect(() => {
    if (!enfocarError.current) return;
    enfocarError.current = false;
    const primero = paso.campos.find((c) => errores[c]);
    const el = primero ? document.querySelector<HTMLElement>(`[data-campo="${primero}"] input, [data-campo="${primero}"] select`) : null;
    el?.focus({ preventScroll: true });
    el?.closest("[data-campo]")?.scrollIntoView({ behavior: reducir ? "auto" : "smooth", block: "center" });
  }, [errores, paso, reducir]);

  const cambiar = (campo: string, valor: string | string[] | boolean, mas: Borrador = {}) => {
    setDatos((d) => (def.extras?.[campo] ? { ...d, extra: { ...d.extra, [campo]: valor } } : { ...d, [campo]: valor, ...mas }) as Borrador);
    // Se borra el error de cada dato que cambió (también los que cambian juntos, como sede y ciudad).
    const tocados = [campo, ...Object.keys(mas)];
    setErrores((e) => {
      if (!tocados.some((k) => e[k])) return e;
      const resto = { ...e };
      for (const k of tocados) delete resto[k];
      return resto;
    });
  };

  const mostrarErrores = (e: Errores, mensaje: string | null, pasoNombre: string = paso.id) => {
    // Un evento por campo con error (solo el nombre del campo, nunca lo escrito).
    const campos = Object.keys(e).slice(0, 10);
    for (const campo of campos) medir("error_validacion", { campo, paso_nombre: pasoNombre, pais: paisMed });
    if (campos.length) seguirF({ evento: "error_validacion", paso: pasoNombre, campos });
    enfocarError.current = true;
    setErrores(e);
    setAviso(mensaje);
  };

  const volver = () => {
    medir("paso_anterior", { paso_nombre: paso.id, paso_numero: indice + 1, pais: paisMed });
    seguirF({ evento: "paso_anterior", paso: paso.id, numero: indice + 1 });
    irA(pasos[indice - 1]!.id);
  };

  /** ¿Ya está inscrita? Se avisa al completar sus datos y no después de llenar todo. Si la consulta falla, sigue: al enviar se revisa otra vez. */
  const yaInscrita = async (): Promise<boolean> => {
    const d = datos as { tipoDocumento?: string; documento?: string; fechaNacimiento?: string };
    try {
      const cuerpo: CuerpoYaInscrita = { pais, tipoDocumento: d.tipoDocumento ?? "", documento: d.documento ?? "", fechaNacimiento: d.fechaNacimiento ?? "" };
      const r = await fetch(RUTA_YA_INSCRITA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(5_000) });
      const { permiso: p } = r.ok ? ((await r.json()) as RespuestaYaInscrita) : {};
      if (!p) return false;
      setPermiso(p);
      return true;
    } catch {
      return false;
    }
  };

  const siguiente = async () => {
    if (comprobando) return;
    const e = erroresDelPaso(revisarBorrador(def, datos, hoy, 2).errores, paso);
    if (Object.keys(e).length) return mostrarErrores(e, null);
    if (paso.id === "personales") {
      setComprobando(true);
      const ya = await yaInscrita();
      setComprobando(false);
      if (ya) {
        errorEnvio("duplicado");
        return setPantalla("duplicado");
      }
    }
    medir("paso_completado", pasoMedido);
    seguirF({ evento: "paso_completado", paso: paso.id, numero: indice + 1, sede: sedeMedida });
    irA(pasos[indice + 1]!.id);
  };

  const enviar = async () => {
    if (enviando) return;
    const r = revisarBorrador(def, datos, hoy, 2);
    const conError = primerPasoConErrores(r.errores, pasos);
    if (conError) {
      setPasoId(conError.id);
      return mostrarErrores(erroresDelPaso(r.errores, conError), null, conError.id);
    }
    // Último paso sin errores: se completa y sale el envío (Meta Lead).
    medir("paso_completado", pasoMedido);
    medir("inscripcion_enviada", { pais: paisMed, sede: sedeMedida });
    seguirF({ evento: "paso_completado", paso: paso.id, numero: indice + 1, sede: sedeMedida });
    seguirF({ evento: "enviada" });
    setEnviando(true);
    setAviso(null);
    setFallo(false);
    // La verificación tarda unos segundos en resolverse: si la persona envía antes, se espera al token (el botón
    // dice "Enviando…") en lugar de rechazar el envío.
    const token = claveTurnstile ? (await turnstile.current?.obtenerToken(20_000)) ?? null : null;
    if (claveTurnstile && !token) {
      errorEnvio("turnstile");
      setEnviando(false);
      return setAviso(t(IU.errores.verificacion));
    }
    // La decisión del banner de cookies viaja con el envío: sin "aceptado", el servidor no avisa a Meta.
    const consentimiento = (window as { __jcConsentimiento?: { analitica: boolean; publicidad: boolean } | null }).__jcConsentimiento ?? undefined;
    const sobre: SobreEnvio = { pais, datos, [CAMPO_TRAMPA]: trampa, iniciadoEn, turnstile: token ?? undefined, idempotencia, origen, consentimiento, sesion, borrador: idBorrador, pase: leerPase(pais), formulario: def.version };
    try {
      const res = await fetch(RUTA_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sobre), signal: AbortSignal.timeout(25_000) });
      const cuerpo = (await res.json().catch(() => ({ error: "interno" }))) as RespuestaExito & RespuestaError;
      if (res.ok && cuerpo.radicado) {
        // Conversión solo una vez: un reintento del mismo envío (yaExistia) no se cuenta de nuevo.
        // event_id = la clave de idempotencia del envío: la misma que usa la API de conversiones (deduplicación en Meta).
        if (!cuerpo.yaExistia) medir("inscripcion_exitosa", { pais: paisMed, radicado: cuerpo.radicado, sede: sedeMedida, event_id: sobre.idempotencia });
        seguirF({ evento: "exitosa" });
        // Inscripción guardada: se borra todo el avance de este dispositivo.
        borrarAvance(pais);
        borrarPase(pais);
        borrarRetorno();
        setExito(cuerpo);
        setPantalla("ok");
        return;
      }
      turnstile.current?.reiniciar();
      if (cuerpo.error === "datos_invalidos" && cuerpo.errores) {
        const p = pasos.find((x) => x.id === cuerpo.paso) ?? primerPasoConErrores(cuerpo.errores, pasos) ?? paso;
        setPasoId(p.id);
        return mostrarErrores(erroresDelPaso(cuerpo.errores, p), t(IU.errores.datos), p.id);
      }
      if (cuerpo.error === "duplicado") {
        errorEnvio("duplicado");
        setPermiso(cuerpo.permiso);
        return setPantalla("duplicado");
      }
      if (cuerpo.error === "cerrada") {
        errorEnvio("cerrada");
        return setPantalla("cerradas");
      }
      if (cuerpo.error === "limite") {
        errorEnvio("limite");
        return setAviso(t(IU.errores.limite));
      }
      // Cualquier otro rechazo no guardó nada: un intento nuevo lleva otra clave de idempotencia.
      setIdempotencia(crypto.randomUUID());
      if (cuerpo.error === "verificacion" || cuerpo.error === "bot") {
        errorEnvio("turnstile");
        return setAviso(t(IU.errores.verificacion));
      }
      // Mantenimiento, base de datos caída o error del servidor: mensaje amable; lo escrito sigue guardado.
      errorEnvio("servidor");
      setFallo(true);
    } catch {
      errorEnvio("red");
      turnstile.current?.reiniciar();
      setFallo(true);
    } finally {
      setEnviando(false);
    }
  };

  const copiar = async (texto: string, cual: "radicado" | "enlace") => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(cual);
    } catch {
      /* sin permiso para el portapapeles: el número sigue en pantalla */
    }
  };

  // ---------- Cada campo ----------
  const respuesta = (c: string) => (def.extras?.[c] ? datos.extra?.[c] : (datos as Record<string, unknown>)[c]);
  const valor = (c: string) => (respuesta(c) as string | undefined) ?? "";
  const lista = (c: string) => (respuesta(c) as string[] | undefined) ?? [];
  const prefijo = `+${TELEFONOS[cfg.telefono].indicativo}`;
  const envolver = (c: string, nodo: ReactNode) => <div key={c} data-campo={c}>{nodo}</div>;

  const campo = (c: string): ReactNode => {
    if (!visibles.has(c)) return null;
    const p = preguntaDe(def, c);
    const comun = { id: `f-${c}`, etiqueta: p.etiqueta, ayuda: p.ayuda, error: errores[c], opcional: esOpcional(def, c) };
    const texto = (extra: Partial<Parameters<typeof CampoTexto>[0]> = {}) =>
      envolver(c, <CampoTexto {...comun} name={c} value={valor(c)} onChange={(e) => cambiar(c, e.target.value)} placeholder={p.placeholder} autoComplete={AUTOCOMPLETAR[c] ?? "off"} maxLength={MAXIMO[c] ?? 80} {...extra} />);
    const telefono = () =>
      envolver(c, <CampoTelefono {...comun} name={c} prefijo={prefijo} value={valor(c)} onChange={(e) => cambiar(c, e.target.value)} placeholder={TELEFONOS[cfg.telefono].ejemplo} autoComplete={AUTOCOMPLETAR[c] ?? "off"} maxLength={24} />);

    if (c === "fechaNacimiento") return envolver(c, <Fecha {...comun} valor={valor(c)} hoy={hoy} alCambiar={(v) => cambiar(c, v)} nota={notaEdad()} />);
    if (c === "correo" || c === "acudienteCorreo") {
      const sugerida = c === "correo" ? sugerenciaCorreo(valor(c)) : null;
      return (
        <div key={c} data-campo={c} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <CampoTexto {...comun} name={c} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete={AUTOCOMPLETAR[c] ?? "off"} maxLength={120} placeholder={p.placeholder} value={valor(c)} onChange={(e) => cambiar(c, e.target.value)} />
          {sugerida ? <span className="sugerencia" role="status">{plantilla(IU.sugerencia, { correo: sugerida })}<button className="btn btn-txt btn-sm" type="button" onClick={() => cambiar(c, sugerida)}>{IU.usarSugerencia}</button></span> : null}
        </div>
      );
    }
    if (c === "whatsapp" || c === "telefonoAlterno" || c === "acudienteTelefono") return telefono();
    if (c === "documento") {
      const tipo = cfg.tiposDocumento.find((x) => x.id === datos.tipoDocumento);
      // Los caracteres que el formato no admite se descartan al escribir o pegar.
      return texto({ ayuda: tipo?.ayuda ?? p.ayuda, inputMode: tipo && tipo.regla.formato !== "numerico" ? "text" : "numeric", maxLength: tipo?.regla.max ?? 20, onChange: (e) => cambiar(c, documentoAlEscribir(tipo?.regla, e.target.value)) });
    }
    if (c === "anioEgreso") return texto({ inputMode: "numeric", placeholder: `Por ejemplo: ${Number(hoy.slice(0, 4)) - 1}` });
    if (c === "promedio") return texto({ inputMode: "decimal", ayuda: [p.ayuda, plantilla(IU.escala, cfg.escalaNotas)].filter(Boolean).join(" ") });
    const extra = def.extras?.[c];
    if (extra?.tipo === "fecha") return envolver(c, <Fecha {...comun} general valor={valor(c)} hoy={hoy} alCambiar={(v) => cambiar(c, v)} />);
    if (extra?.tipo === "numero") return texto({ inputMode: "decimal", maxLength: 12, ayuda: [p.ayuda, extra.limites && plantilla(IU.escala, extra.limites)].filter(Boolean).join(" ") || undefined });
    if (extra?.tipo === "texto") return texto({ maxLength: MAX_TEXTO_EXTRA });

    // Una opción retirada solo sigue a la vista de quien ya la había elegido.
    const elegidas = VARIAS.has(c) || extra?.tipo === "varias" ? lista(c) : [valor(c)];
    const vigentes = opcionesDe(def, c);
    const opciones = vigentes && [...vigentes, ...(def.retiradas?.[c] ?? []).filter((o) => elegidas.includes(o.id))];
    if (opciones && (FORMA[c] || extra)) {
      // Una sola respuesta que se guarda como lista (población en los países donde es única).
      const unicaEnLista = c === "poblaciones" && def.reglas.poblacionUnica;
      const varias = (VARIAS.has(c) || extra?.tipo === "varias") && !unicaEnLista;
      const alCambiar = (v: string, marcado: boolean) => {
        if (unicaEnLista) return cambiar(c, [v]);
        if (!varias) return cambiar(c, v);
        const actual = lista(c);
        // "Ninguna" y "Prefiero no responder" no se combinan con otras.
        const siguienteLista = !marcado ? actual.filter((x) => x !== v) : EXCLUYENTES.includes(v) ? [v] : [...actual.filter((x) => !EXCLUYENTES.includes(x)), v];
        cambiar(c, siguienteLista);
      };
      return envolver(c, (
        <GrupoOpciones {...comun} opciones={opciones.map((o) => ({ valor: o.id, etiqueta: t(o.etiqueta) }))} tipo={varias ? "varias" : "una"} forma={FORMA[c] ?? "lista"}
          valor={VARIAS.has(c) || varias ? lista(c) : valor(c)} alCambiar={alCambiar} />
      ));
    }
    return texto();
  };

  function notaEdad(): string | undefined {
    const edad = edadDe(datos, hoy);
    if (edad === null || edad < cfg.edad.minima) return undefined;
    return plantilla(t(IU.edad), { edad }) + (menor ? t(IU.edadMenor) : "");
  }

  // ---------- Pantallas finales ----------
  const cabecera = (
    <header className="fh">
      <div className="wrap fw">
        <div className="fh-marca">
          <a href={rutaLanding} className="foco" style={{ display: "block", flex: "none" }} aria-label={IU.volver}><img className="fh-logo" src="/logo-jc-redondo.webp" alt="Jóvenes creaTIvos" width={58} height={52} /></a>
          <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
            <span className="fh-t">{plantilla(IU.titulo, { anio })}</span>
            <span className="fh-s"><span className="bd"><Bandera pais={pais} /></span>{cfg.nombre}</span>
          </span>
        </div>
        {pantalla === "formulario" && p1 && inicio ? (
          <a className="fh-sobre" href={rutaSobre} target="_blank" rel="noopener">{inicio.sobrePrograma}<Icono nombre="externo" tam={16} /><span className="solo-lector"> {IU.pestanaNueva}</span></a>
        ) : <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {pantalla === "formulario" ? <span className="guardado"><Icono nombre="visto" tam={18} estilo={{ color: "hsl(146.1 60.5% 29.8%)" }} />{IU.guardado}</span> : null}
          <a className="btn btn-ter btn-sm" href={rutaLanding} aria-label={IU.volver}><Icono nombre="flecha-atras" tam={20} /><span className="vt">{IU.volver}</span></a>
        </div>}
      </div>
    </header>
  );

  if (pantalla !== "formulario") {
    const centro = { justifyContent: "center" } as const;
    return (
      <div className="jc fpg" data-pais={paisMed}>
        <PanelDocumento />
        {cabecera}
        <main className="wrap fw fcol" style={centro}>
          {pantalla === "ok" && exito ? (
            <section className="fcard centro" aria-labelledby="t-ok">
              <div className="ok-logo" aria-hidden="true">
                {[0.25, 0.55].map((retraso) => <m.span key={retraso} initial={{ opacity: reducir ? 0 : 0.9, scale: 0.7 }} animate={{ opacity: 0, scale: 1.7 }} transition={{ duration: reducir ? 0 : DURACION.ondas, ease: curva, delay: retraso }} />)}
                <m.img src="/logo-jc-redondo.webp" alt="" width={132} height={117} initial={reducir ? false : { opacity: 0, scale: 0.6, rotate: -12 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: DURACION.logo, ease: curva }} />
              </div>
              <h1 id="t-ok" className="ft" ref={titulo} tabIndex={-1}>{IU.ok.titulo}</h1>
              <p className="fs" style={{ margin: 0 }}>{plantilla(IU.ok.cuerpo, { nombre: exito.nombres, anio, pais: cfg.nombre })}</p>
              <div className="rad">
                <span style={{ fontSize: 14, fontWeight: 600, color: "hsl(33.2 86.2% 74.5%)" }}>{IU.ok.radicado}</span>
                <span style={{ fontSize: "clamp(26px, 5vw, 34px)", fontWeight: 700, letterSpacing: ".04em", fontVariantNumeric: "tabular-nums" }}>{exito.radicado}</span>
                <button className="btn btn-ter-b btn-sm" type="button" onClick={() => copiar(exito.radicado, "radicado")} aria-label={copiado === "radicado" ? IU.ok.copiado : `${IU.ok.copiar} el número de inscripción`}><span aria-live="polite">{copiado === "radicado" ? IU.ok.copiado : IU.ok.copiar}</span></button>
              </div>
              <p style={{ fontSize: 15, lineHeight: 1.5, color: "hsl(231.9 20.2% 41.8%)" }}>
                {t(IU.ok.guardar).split("{correo}")[0]}<a href={`mailto:${CONTACTO.correo}`}>{CONTACTO.correo}</a>{t(IU.ok.guardar).split("{correo}")[1]}
              </p>
              <ol className="sigue">{IU.ok.pasos.map((p) => <li key={p.titulo}><span><strong>{p.titulo}</strong>{p.texto}</span></li>)}</ol>
              <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12, textAlign: "left" }}>
                <span style={{ fontSize: 17, fontWeight: 700 }}>{t(IU.ok.compartir)}</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  <a className="btn btn-sec" href={`https://wa.me/?text=${encodeURIComponent(`${IU.ok.mensajeCompartir} ${window.location.origin}${rutaLanding}`)}`} target="_blank" rel="noopener" data-track="compartir" data-canal="whatsapp" data-pais={paisMed}>WhatsApp</a>
                  <a className="btn btn-ter" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`${window.location.origin}${rutaLanding}`)}`} target="_blank" rel="noopener" data-track="compartir" data-canal="facebook" data-pais={paisMed}>Facebook</a>
                  <button className="btn btn-ter" type="button" onClick={() => copiar(`${window.location.origin}${rutaLanding}`, "enlace")} data-track="compartir" data-canal="enlace" data-pais={paisMed}><span aria-live="polite">{copiado === "enlace" ? IU.ok.enlaceCopiado : IU.ok.enlace}</span></button>
                </div>
              </div>
              <a className="btn btn-pri btn-lg" href={rutaLanding} style={{ width: "100%" }}>{IU.volver}</a>
            </section>
          ) : pantalla === "duplicado" ? (
            <section className="fcard centro" style={{ alignItems: "flex-start", textAlign: "left" }} aria-labelledby="t-dup">
              <span style={{ width: 64, height: 64, borderRadius: "50%", background: "hsl(218.8 68% 95.1%)", color: "hsl(221.2 71.2% 42.2%)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="documento" tam={30} /></span>
              <h1 id="t-dup" className="ft" ref={titulo} tabIndex={-1}>{t(IU.duplicado.titulo)}</h1>
              <p className="fs" style={{ margin: 0 }}>{plantilla(t(IU.duplicado.cuerpo), { anio, pais: cfg.nombre })}</p>
              {permiso ? <YaInscrita permiso={permiso} t={t} /> : null}
              <p style={{ fontSize: 16, lineHeight: 1.5 }}>{t(IU.duplicado.sinAcceso)} <a href={`mailto:${CONTACTO.correo}`}>{CONTACTO.correo}</a> {IU.duplicado.conDocumento}</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                <a className="btn btn-sec btn-lg" href={rutaLanding}>{IU.volver}</a>
                <button className="btn btn-ter btn-lg" type="button" onClick={() => { setPermiso(undefined); irA("personales"); setPantalla("formulario"); }}>{t(IU.duplicado.volver)}</button>
              </div>
            </section>
          ) : (
            <Cerradas def={def} anio={anio} rutaLanding={rutaLanding} etapa={etapa} />
          )}
        </main>
      </div>
    );
  }

  // ---------- Formulario ----------
  const nErrores = Object.keys(errores).length;
  const numero = (id: string) => pasos.findIndex((p) => p.id === id) + 1;

  return (
    <div className={p1 ? "jc fpg p1" : "jc fpg"} data-pais={paisMed}>
      <PanelDocumento />
      {cabecera}
      <div className="wrap fw fprog">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, fontSize: 14 }}>
          <span style={{ fontWeight: 700 }}>{plantilla(IU.progreso, { n: indice + 1, pct: Math.round((indice / pasos.length) * 100) })}</span>
          <span style={{ color: "hsl(231.9 20.2% 41.8%)" }}>{t(paso.corto)}</span>
        </div>
        <div className="fprog-b" role="progressbar" aria-label={IU.progresoAria} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((indice / pasos.length) * 100)} aria-valuetext={plantilla(IU.progreso, { n: indice + 1, pct: Math.round((indice / pasos.length) * 100) })}>
          <m.div initial={false} animate={{ scaleX: Math.max(0.03, indice / pasos.length) }} transition={{ duration: reducir ? 0 : DURACION.barra, ease: curva }} />
        </div>
      </div>

      {prorrogaHasta ? (
        <div className="wrap fw" style={{ marginTop: 16 }}>
          <div className="aviso info" role="status"><Icono nombre="reloj" />
            <span><strong>{IU.prorroga.titulo}</strong> {plantilla(t(IU.prorroga.cuerpo), { hasta: fechaPlazo(prorrogaHasta, pais), pais: cfg.nombre })}</span>
          </div>
        </div>
      ) : null}
      <div className="wrap fw fcol">
        <m.main className="fcard" initial={reducir ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DURACION.entrada, ease: curva }}>
          {pregunta && arranque.local ? (
            <section className="f-avance" aria-labelledby="f-titulo">
              <span className="f-avance-ic" aria-hidden="true"><Icono nombre="documento" tam={30} /></span>
              <h1 id="f-titulo" className="ft" ref={titulo} tabIndex={-1}>{t(IU.avance.titulo)}</h1>
              <p className="fs">{plantilla(t(IU.avance.texto), { fecha: new Intl.DateTimeFormat("es", { day: "numeric", month: "long" }).format(arranque.local.guardado) })}</p>
              <div className="f-avance-b">
                <button id="continuar_avance" className="btn btn-pri btn-lg" type="button" onClick={continuarAvance}>{IU.avance.continuar}<Icono nombre="flecha" clase="fl" /></button>
                <button id="empezar_de_nuevo" className="btn btn-ter btn-lg" type="button" aria-haspopup="dialog" onClick={() => setConfirmando(true)}>{IU.avance.empezar}</button>
              </div>
              <p className="f-borrador"><Icono nombre="escudo" tam={18} /><span>{t(IU.avance.aviso)}</span></p>
              <DialogoConfirmar abierto={confirmando} textos={IU.avance.confirmar} alConfirmar={empezarDeNuevo} alCerrar={() => setConfirmando(false)} />
            </section>
          ) : (
          <form noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); if (ultimo) void enviar(); else void siguiente(); }}>
            <AnimatePresence mode="wait" initial={false}>
              <m.section key={paso.id} aria-labelledby="f-titulo" variants={variantesPaso(reducir)} initial="entra" animate="esta" exit="sale">
                {p1 && inicio ? (
                  <PasoInicio def={def} inicio={inicio} datos={datos} errores={errores} paisMed={paisMed} titulo={titulo} cambiar={cambiar} />
                ) : (
                  <>
                    <h1 id="f-titulo" className="ft" ref={titulo} tabIndex={-1}>{t(paso.titulo)}</h1>
                    {paso.descripcion ? <p className="fs">{t(paso.descripcion)}</p> : null}
                  </>
                )}
                {retomada === "ok" ? (
                  <div className="aviso priv" role="status"><Icono nombre="visto" />
                    <span><strong>{plantilla(t(IU.retomada.titulo), { nombre: String((datos as { nombres?: string }).nombres ?? "").split(" ")[0] ?? "" })}</strong> {t(IU.retomada.texto)}{" "}
                      <button id="retomar_inscripcion" type="button" className="btn btn-txt btn-sm" onClick={continuarRetomada}>{IU.retomada.boton}</button></span>
                  </div>
                ) : retomada === "vencido" ? (
                  <div className="aviso priv" role="status"><Icono nombre="info" /><span>{t(IU.retomada.vencido)}</span></div>
                ) : null}

                {paso.id === "sociodemograficos" ? (
                  <div className="aviso priv"><Icono nombre="escudo" /><span><strong>{IU.privacidadTitulo}</strong> {t(IU.privacidad)} <a href="/privacidad" target="_blank" rel="noopener">{IU.privacidadEnlace}</a></span></div>
                ) : null}
                {nErrores > 0 && !p1 ? (
                  <div className="aviso mal" role="alert"><Icono nombre="alerta" /><span><strong>{nErrores === 1 ? IU.falta1 : plantilla(IU.faltan, { n: nErrores })}</strong> {aviso ?? IU.marcamos}</span></div>
                ) : aviso && !(p1 && nErrores > 0) ? (
                  <div className="aviso mal" role="alert"><Icono nombre="alerta" /><span>{aviso}</span></div>
                ) : null}

                {paso.id === "resumen" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 28 }}>
                    {pasos.filter((p) => p.id !== "resumen" && p.id !== "autorizacion").map((p) => (
                      <div key={p.id} className="res">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                          <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{t(p.corto)}</h2>
                          <button className="btn btn-txt btn-sm" type="button" onClick={() => irA(p.id)}>{IU.editar}<span className="solo-lector"> {t(p.corto)}</span></button>
                        </div>
                        <dl style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                          {p.campos.filter((c) => visibles.has(c) && c !== "ciudadOtra").map((c) => ({ c, v: textoRespuesta(def, c, datos) })).filter((f) => f.v).map((f) => (
                            <div key={f.c} className="fila-res"><dt>{preguntaDe(def, f.c).etiqueta}</dt><dd>{f.v}</dd></div>
                          ))}
                        </dl>
                      </div>
                    ))}
                  </div>
                ) : paso.id === "autorizacion" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 28 }}>
                    <details className="leg" open>
                      <summary>{def.legal.titulo}<Icono nombre="abajo" /></summary>
                      <div>
                        {def.legal.parrafos.map((p) => <p key={p}>{p}</p>)}
                        <a href="/privacidad" target="_blank" rel="noopener" style={{ fontWeight: 600 }}>{IU.autorizacion.politica}</a>{" · "}
                        <a href={POLITICA_OFICIAL.url} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>{POLITICA_OFICIAL.corto}</a>
                      </div>
                    </details>
                    {def.legal.consentimientos.filter((c) => casillas.includes(CASILLA[c.clave])).map((c) => {
                      const id = CASILLA[c.clave];
                      return (
                        <div key={id} data-campo={id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          <CasillaAcepta id={id} marcada={(datos as Record<string, unknown>)[id] === true} error={errores[id]} alCambiar={(v) => cambiar(id, v)}>
                            {c.clave === "privacidad" ? <>Leí y acepto la <a href="/privacidad" target="_blank" rel="noopener">Política de Tratamiento de Datos</a> de la Fundación ROFÉ</>
                              : c.clave === "datos" ? (
                                <>
                                  {c.texto} (ver la <a href="/privacidad" target="_blank" rel="noopener">Política de Tratamiento de Datos</a> y el{" "}
                                  <a href={POLITICA_OFICIAL.url} target="_blank" rel="noopener">documento oficial (PDF)</a>)
                                </>
                              ) : c.texto}
                          </CasillaAcepta>
                        </div>
                      );
                    })}
                    {fallo ? (
                      <div className="aviso mal" role="alert" style={{ marginTop: 0 }}>
                        <Icono nombre="alerta" />
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          <span><strong>{IU.errores.conexionTitulo}</strong> {t(IU.errores.conexion)}</span>
                          <button className="btn btn-sec btn-sm" type="button" onClick={() => void enviar()} disabled={enviando} style={{ alignSelf: "flex-start" }}>{IU.errores.reintentar}</button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  p1 ? null : paso.id === "ubicacion"
                    ? <PasoCiudad def={def} datos={datos} errores={errores} paisMed={paisMed} cambiar={cambiar} />
                    : <div className="campos">{paso.campos.map(campo)}</div>
                )}
              </m.section>
            </AnimatePresence>

            {/* Verificación de seguridad: se monta desde el resumen (fuera del paso animado, para no reiniciarse al
                cambiar de paso) y así el token suele estar listo al llegar a "Enviar". Es invisible salvo que
                Cloudflare pida una interacción. */}
            {claveTurnstile && indice >= pasos.length - 2 ? <Turnstile ref={turnstile} claveSitio={claveTurnstile} etiqueta={IU.autorizacion.verificacion} /> : null}

            {/* Campo trampa: invisible para personas; los bots que llenan todo lo completan. */}
            <div className="trampa" aria-hidden="true">
              <label htmlFor={CAMPO_TRAMPA}>No llenar</label>
              <input id={CAMPO_TRAMPA} name={CAMPO_TRAMPA} tabIndex={-1} autoComplete="off" value={trampa} onChange={(e) => setTrampa(e.target.value)} />
            </div>

            {muestraAvisoDatos(paso.id) ? (
              <p className="f-borrador"><Icono nombre="escudo" tam={18} /><span>{t(IU.avisoBorrador)} <a href="/privacidad#borradores" target="_blank" rel="noopener">{IU.avisoBorradorEnlace}</a></span></p>
            ) : null}
            <footer className={p1 ? "ff p1-ff" : "ff"}>
              {indice > 0 ? <button id="anterior" className="btn btn-ter" type="button" onClick={volver} disabled={enviando}><Icono nombre="flecha-atras" tam={20} />{IU.anterior}</button> : p1 ? null : <span />}
              {ultimo ? (
                <button id="enviar_inscripcion" className="btn btn-pri btn-lg" type="submit" aria-busy={enviando || undefined} aria-disabled={enviando || undefined} data-pais={paisMed}>{enviando ? IU.enviando : IU.enviar}</button>
              ) : (
                <button id={`siguiente_${paso.id}`} className="btn btn-pri btn-lg" type="submit" aria-busy={comprobando || undefined}>{p1 && inicio ? inicio.boton : IU.siguiente}<Icono nombre="flecha" clase="fl" /></button>
              )}
              {p1 && inicio ? (
                <p className="p1-conf"><span><Icono nombre="candado" tam={18} />{inicio.confianza[0]}</span><span><Icono nombre="escudo" tam={18} />{inicio.confianza[1]}</span></p>
              ) : null}
            </footer>
          </form>
          )}
          {p1 ? null : <p className="f-legal"><a href="/privacidad" target="_blank" rel="noopener">Política de privacidad</a><BotonPreferencias className="f-legal-btn" /></p>}
        </m.main>

        {p1 ? null : <aside className="lado" aria-label={IU.tuInscripcion}>
          <div className="lado-c">
            <span style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{IU.tuInscripcion}</span>
            <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              {pasos.slice(0, indice + 1).map((p, k) => (
                <li key={p.id} className={k < indice ? "pl hecho" : k === indice ? "pl actual" : "pl"} aria-current={k === indice ? "step" : undefined}>
                  <span className="num">{k < indice ? <Icono nombre="visto" tam={14} estilo={{ strokeWidth: 2.6 }} /> : numero(p.id)}</span><span>{t(p.corto)}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="lado-i">
            <span><Icono nombre="birrete" /><span><strong>{IU.lateral.gratis}</strong> {IU.lateral.gratisTexto}</span></span>
            <span><Icono nombre="escudo" /><span>{IU.lateral.confidencial}</span></span>
            <span><Icono nombre="sobre" /><span className="lado-correo"><span>{IU.lateral.dudas}</span><a href={`mailto:${CONTACTO.correo}`}>{CONTACTO.correo}</a></span></span>
          </div>
        </aside>}
      </div>
      {p1 && inicio ? <PieInicio inicio={inicio} /> : null}
    </div>
  );
}

/** Casilla del formulario que corresponde a cada consentimiento. */
const CASILLA = { privacidad: "aceptaPrivacidad", datos: "autorizaDatos", acudiente: "autorizaAcudiente" } as const;

/** Fecha de nacimiento con tres listas (día, mes y año): más fácil que un calendario para elegir un año lejano. */
function Fecha({ id, etiqueta, ayuda, opcional, valor, error, hoy, nota, general, alCambiar }: { id: string; etiqueta: string; ayuda?: string; opcional?: boolean; valor: string; error?: string; hoy: string; nota?: string; /** No es la de nacimiento. */ general?: boolean; alCambiar: (iso: string) => void }) {
  const [partes, setPartes] = useState<[string, string, string]>(() => { const p = valor.split("-"); return p.length === 3 ? [p[0]!, p[1]!, p[2]!] : ["", "", ""]; });
  const anioHoy = Number(hoy.slice(0, 4));
  const poner = (k: 0 | 1 | 2, v: string) => {
    const n: [string, string, string] = [...partes];
    n[k] = v;
    setPartes(n);
    alCambiar(n[0] && n[1] && n[2] ? n.join("-") : "");
  };
  const clase = error ? "input is-error" : "input";
  const anios = general ? Array.from({ length: 86 }, (_, k) => anioHoy + 5 - k) : Array.from({ length: 40 }, (_, k) => anioHoy - 10 - k);
  const auto = (parte: string) => (general ? "off" : `bday-${parte}`);
  const dos = (n: number) => String(n).padStart(2, "0");
  return (
    <fieldset className="campo" aria-describedby={[ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(" ") || undefined}>
      <legend className="lbl">{etiqueta}{opcional ? <span className="opcional"> (opcional)</span> : null}</legend>
      {ayuda ? <span id={`${id}-ayuda`} className="ayuda" style={{ marginTop: -4 }}>{ayuda}</span> : null}
      <div className="fecha">
        <select className={clase} aria-label={IU.dia} autoComplete={auto("day")} value={partes[2]} onChange={(e) => poner(2, e.target.value)}>
          <option value="">{IU.dia}</option>{Array.from({ length: 31 }, (_, k) => <option key={k} value={dos(k + 1)}>{k + 1}</option>)}
        </select>
        <select className={clase} aria-label={IU.mes} autoComplete={auto("month")} value={partes[1]} onChange={(e) => poner(1, e.target.value)}>
          <option value="">{IU.mes}</option>{IU.meses.map((mes, k) => <option key={mes} value={dos(k + 1)}>{mes}</option>)}
        </select>
        <select className={clase} aria-label={IU.anio} autoComplete={auto("year")} value={partes[0]} onChange={(e) => poner(0, e.target.value)}>
          <option value="">{IU.anio}</option>{anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      {nota && !error ? <span className="nota" role="status"><Icono nombre="info" />{nota}</span> : null}
      {error ? <MensajeError id={`${id}-error`}>{error}</MensajeError> : null}
    </fieldset>
  );
}

/** Estado "inscripciones cerradas" (también lo usa la página cuando el país ya cerró). */
export function Cerradas({ def, anio, rutaLanding, etapa }: { def: DefinicionPais; anio: string; rutaLanding: string; etapa: string }) {
  const tr = def.config.trato;
  return (
    <section className="fcard centro" style={{ alignItems: "flex-start", textAlign: "left" }} aria-labelledby="t-cer">
      <span style={{ width: 64, height: 64, borderRadius: "50%", background: "hsl(231.9 22.2% 92.9%)", color: "hsl(231.9 77.1% 20.6%)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="candado" tam={30} /></span>
      <h1 id="t-cer" className="ft">{plantilla(IU.cerradas.titulo, { pais: def.config.nombre, etapa })}</h1>
      <p className="fs" style={{ margin: 0 }}>{plantilla(IU.cerradas.cuerpo, { anio, etapa })}</p>
      <p style={{ fontSize: 16, lineHeight: 1.5 }}>{txt(IU.cerradas.dudas, tr)} <a href={`mailto:${CONTACTO.correo}`}>{CONTACTO.correo}</a> {txt(IU.cerradas.dudas2, tr)}</p>
      <a className="btn btn-sec btn-lg" href={rutaLanding}>{IU.volver}</a>
    </section>
  );
}
