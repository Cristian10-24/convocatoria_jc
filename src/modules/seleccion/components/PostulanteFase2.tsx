"use client";
// Página de la persona en la fase 2: hacer la prueba y responder dos preguntas (diseño aprobado, dic. 2026). Nunca muestra
// el usuario ni la contraseña: van solo por correo. Lo que se escribe se guarda solo; sin conexión, queda en el dispositivo.
import { Check, CircleCheck, Clock, ExternalLink, Link2Off, LoaderCircle, Mail, MailCheck, Smartphone, TriangleAlert, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import type { Acceso, EstadoFase2, Respuestas, VistaFase2 } from "../fase2/api";
import { CORREO_AYUDA, HORAS_ENLACE, MAX_RESPUESTA, MIN_RESPUESTA, MINUTOS_OTRO_ENVIO, respuestaCompleta, type Fechas } from "../fase2/config";
import "./postulante.css";

const GUARDADO = "jc-fase2";
const ESPERA_GUARDAR = 1500, REVISAR_CADA = 60_000;
type Fallo = { status: number; error?: string };

async function pedir<T>(ruta: string, cuerpo: object): Promise<{ ok: true; datos: T } | ({ ok: false } & Fallo)> {
  try {
    const res = await fetch(`/api/fase-2/${ruta}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(30_000) });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    return res.ok ? { ok: true, datos: json } : { ok: false, status: res.status, error: json.error };
  } catch {
    return { ok: false, status: 0 };
  }
}
// El navegador puede negar el almacenamiento (modo privado): la página funciona igual, sin recordar.
const leer = (a: "session" | "local", k: string): string | null => { try { return window[`${a}Storage`].getItem(k); } catch { return null; } };
const poner = (a: "session" | "local", k: string, v: string | null) => { try { if (v === null) window[`${a}Storage`].removeItem(k); else window[`${a}Storage`].setItem(k, v); } catch { /* sin almacenamiento */ } };

export default function PostulanteFase2() {
  const [estado, setEstado] = useState<EstadoFase2 | "cargando" | "fallo" | "limite">("cargando");
  const token = useRef("");

  const permiso = useCallback(() => token.current, []);

  const cargar = useCallback(async (callada = false) => {
    if (!token.current) return setEstado({ tipo: "no_valido" });
    const usado = token.current, r = await pedir<{ estado: EstadoFase2 }>("estado", { token: usado });
    // Si mientras tanto se abrió otro enlace, esta respuesta es de otra persona.
    if (usado !== token.current) return;
    if (!r.ok) { if (!callada) setEstado(r.status === 429 ? "limite" : "fallo"); return; }
    const e = r.datos.estado;
    if (e.tipo === "abierto") { token.current = e.pase; poner("session", GUARDADO, e.pase); }
    setEstado(e);
  }, []);

  useEffect(() => {
    const tomar = () => {
      const nuevo = window.location.hash.slice(1);
      if (nuevo) {
        window.history.replaceState(null, "", window.location.pathname);
        poner("session", GUARDADO, nuevo);
      }
      const t = nuevo || leer("session", GUARDADO) || "";
      if (t && t === token.current) return;
      token.current = t;
      setEstado("cargando");
      void cargar();
    };
    tomar();
    window.addEventListener("hashchange", tomar);
    return () => window.removeEventListener("hashchange", tomar);
  }, [cargar]);

  // Al volver a la pestaña se pregunta si ya llegó el resultado.
  useEffect(() => {
    let ultima = Date.now();
    const volver = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < REVISAR_CADA) return;
      ultima = Date.now();
      void cargar(true);
    };
    document.addEventListener("visibilitychange", volver);
    return () => document.removeEventListener("visibilitychange", volver);
  }, [cargar]);

  const vista = typeof estado === "object" && estado.tipo === "abierto" ? estado.vista : null;
  return (
    <div className="f2p">
      <header className="f2p-cab"><div className="f2p-ancho">
        <img src="/logo-jc-redondo.webp" alt="Jóvenes creaTIvos" width={52} height={52} />
        <div><b>Fase 2 · 2027</b>{vista ? <span className="f2p-pais"><Bandera pais={vista.pais} />{NOMBRE_PAIS[vista.pais]}</span> : null}</div>
      </div></header>
      <main className="f2p-ancho f2p-cuerpo">
        {vista ? <Tareas key={vista.clave} v={vista} permiso={permiso} recargar={cargar} />
          : typeof estado === "object" && estado.tipo === "vencido" ? <Vencido e={estado} permiso={permiso} />
          : <Mensaje cargando={estado === "cargando"}>{
            estado === "cargando" ? <h1 role="status">Abriendo tu página…</h1>
              : estado === "fallo" || estado === "limite" ? <><h1>No pudimos abrir tu página</h1><p role="alert">{estado === "limite" ? "Hubo muchos intentos seguidos. Espera unos minutos y vuelve a intentar." : "Revisa tu conexión y vuelve a intentar."}</p><button type="button" className="f2p-btn pri" onClick={() => { setEstado("cargando"); void cargar(); }}>Intentar de nuevo</button></>
              : <><Link2Off size={40} /><h1>Este enlace no es válido</h1><p>Abre esta página desde el botón o el enlace del último correo que te enviamos. Si no lo encuentras, mira también la carpeta de spam o escríbenos a <Ayuda />.</p></>}
          </Mensaje>}
      </main>
    </div>
  );
}

const [BUZON, DOMINIO] = CORREO_AYUDA.split("@");
const Ayuda = () => <a href={`mailto:${CORREO_AYUDA}`}>{BUZON}<wbr />@{DOMINIO}</a>;
function Mensaje({ children, cargando }: { children: ReactNode; cargando?: boolean }) {
  return <section className="f2p-caja f2p-sola" aria-busy={cargando || undefined}>{children}</section>;
}
const plazo = (f: Fechas) => <><b>{f.hasta} a las {f.hora}</b>, hora de Colombia{f.aca ? `. ${f.aca}` : ""}</>;

function Vencido({ e, permiso }: { e: Extract<EstadoFase2, { tipo: "vencido" }>; permiso: () => string }) {
  const [paso, setPaso] = useState<"" | "enviando" | "enviado" | "limite" | "fallo">("");
  const terminada = e.momento === "terminada", t = (tu: string, vos: string) => (e.trato === "vos" ? vos : tu);
  async function nuevo() {
    setPaso("enviando");
    const r = await pedir("enlace", { token: permiso() });
    setPaso(r.ok ? "enviado" : r.status === 429 ? "limite" : "fallo");
  }
  return (
    <Mensaje>
      <Link2Off size={40} />
      <h1>Este enlace ya venció</h1>
      {terminada ? <p>El plazo de la fase 2 terminó el {e.fechas.hasta}. El resultado llega a tu correo.</p> : <>
        <p>Por seguridad, cada enlace dura {HORAS_ENLACE} horas. {t("Puedes", "Podés")} pedir uno nuevo y te lo enviamos a <b>{e.correo}</b>.</p>
        <p>El plazo para hacer la prueba y responder las preguntas es el {plazo(e.fechas)}.</p>
        {paso === "enviado" || paso === "limite" ? (
          <div className="f2p-aviso bien" role="status"><MailCheck /><div><b>{t("Revisa", "Revisá")} tu correo</b><div>{paso === "enviado" ? "El enlace llega en unos minutos." : `Ya pediste un enlace. Si no llega, espera ${MINUTOS_OTRO_ENVIO} minutos para pedir otro.`} {t("Mira", "Mirá")} también la carpeta de spam.</div></div></div>
        ) : <button type="button" className="f2p-btn pri" disabled={paso === "enviando"} onClick={() => void nuevo()}>{paso === "enviando" ? <LoaderCircle className="f2p-giro" /> : null}Enviarme un enlace nuevo</button>}
        {paso === "fallo" ? <div className="f2p-aviso mal" role="alert"><TriangleAlert /><div>No pudimos enviarlo. {t("Inténtalo", "Intentalo")} otra vez en unos minutos.</div></div> : null}
      </>}
    </Mensaje>
  );
}

type Borrador = Respuestas & { en: number };
const claveLocal = (v: VistaFase2) => `${GUARDADO}-respuestas-${v.clave}`;
function borradorLocal(v: VistaFase2): Borrador | null {
  try {
    const b = JSON.parse(leer("local", claveLocal(v)) ?? "null") as Borrador | null;
    return b && typeof b.a === "string" && typeof b.b === "string" && typeof b.en === "number" ? b : null;
  } catch { return null; }
}
const guardarLocal = (v: VistaFase2, x: Respuestas) => poner("local", claveLocal(v), JSON.stringify({ ...x, en: Date.now() } satisfies Borrador));
/** Lo que quedó en este dispositivo sin llegar al servidor, si es más nuevo que lo que el servidor tiene. */
function pendiente(v: VistaFase2): Respuestas | null {
  const b = borradorLocal(v);
  return b && !v.enviadasEn && b.en > (v.guardadoEn ?? 0) ? { a: b.a, b: b.b } : null;
}

type Marca = "" | "guardando" | "guardado" | "dispositivo";
function Tareas({ v, permiso, recargar }: { v: VistaFase2; permiso: () => string; recargar: (callada?: boolean) => Promise<void> }) {
  const t = (tu: string, vos: string) => (v.trato === "vos" ? vos : tu);
  // Termina en «a. m.» o «p. m.»: no lleva otro punto después.
  const cuando = (ms: number) => fechaHora(aLocal(ms, v.pais));
  // Se monta después de consultar el estado, siempre en el navegador: puede leer el dispositivo desde el principio.
  const [red, setRed] = useState(() => navigator.onLine);
  const [local] = useState(() => pendiente(v));
  const [r, setR] = useState<Respuestas>(local ?? v.respuestas ?? { a: "", b: "" });
  const [escribe, setEscribe] = useState(Boolean(r.a || r.b));
  const [enviadas, setEnviadas] = useState(v.enviadasEn);
  const [marca, setMarca] = useState<Marca>(local ? "dispositivo" : v.guardadoEn ? "guardado" : "");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [espera, setEspera] = useState(false);
  // Lo último que se escribió, lo último que el servidor recibió y si hay una petición en curso.
  const actual = useRef(r), subido = useRef(v.respuestas ?? { a: "", b: "" }), ocupado = useRef(false), reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const enviadasEn = v.enviadasEn ?? enviadas, abierta = v.momento === "abierta";

  const clave = claveLocal(v);
  const guardar = useCallback(async () => {
    clearTimeout(reloj.current);
    if (ocupado.current) return;
    ocupado.current = true;
    // Si se siguió escribiendo mientras se guardaba, se guarda otra vez.
    while (actual.current.a !== subido.current.a || actual.current.b !== subido.current.b) {
      const x = actual.current;
      setMarca("guardando");
      const res = await pedir<{ guardadoEn: number; enviadasEn: number | null }>("respuestas", { token: permiso(), ...x, enviar: false });
      if (!res.ok) {
        setMarca("dispositivo");
        // El enlace venció o la fase terminó: la página lo muestra. Lo escrito sigue en el dispositivo.
        if (res.status === 410 || res.status === 409) void recargar();
        break;
      }
      subido.current = x;
      if (res.datos.enviadasEn) {
        setEnviadas(res.datos.enviadasEn);
        poner("local", clave, null);
        void recargar(true);
        break;
      }
      if (actual.current === x) { setMarca("guardado"); poner("local", clave, null); } else await new Promise((listo) => setTimeout(listo, ESPERA_GUARDAR));
    }
    ocupado.current = false;
  }, [recargar, permiso, clave]);

  useEffect(() => {
    if (abierta && !enviadasEn) reloj.current = setTimeout(() => void guardar(), 0);
    const ver = () => { setRed(navigator.onLine); if (navigator.onLine && abierta && !enviadasEn) void guardar(); };
    window.addEventListener("online", ver);
    window.addEventListener("offline", ver);
    return () => { window.removeEventListener("online", ver); window.removeEventListener("offline", ver); };
  }, [guardar, abierta, enviadasEn]);
  useEffect(() => () => clearTimeout(reloj.current), []);

  function cambiar(k: "a" | "b", texto: string) {
    const x = { ...actual.current, [k]: texto };
    actual.current = x;
    setR(x);
    setError("");
    guardarLocal(v, x);
    setMarca("dispositivo");
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => void guardar(), ESPERA_GUARDAR);
  }
  async function enviar() {
    clearTimeout(reloj.current);
    setEnviando(true);
    setError("");
    const res = await pedir<{ enviadasEn: number }>("respuestas", { token: permiso(), ...actual.current, enviar: true });
    setEnviando(false);
    if (res.ok) {
      setEnviadas(res.datos.enviadasEn);
      poner("local", claveLocal(v), null);
      return void recargar(true);
    }
    if (res.status === 410 || res.status === 409) void recargar();
    setError(res.status === 409 ? "El plazo ya terminó y no pudimos recibir tus respuestas." : res.status === 429 ? "Hubo muchos intentos seguidos. Espera unos minutos." : "No pudimos enviarlas. Lo que escribiste sigue guardado: intenta otra vez.");
  }
  function abrir() {
    void pedir("abrir", { token: permiso() }).then(() => setEspera(true));
  }

  const prueba = v.pruebaRealizada ? "hecha" : v.acceso.estado === "en_camino" ? "camino" : v.abrioLaPrueba || espera ? "espera" : "pendiente";
  const listas = Number(prueba === "hecha") + Number(Boolean(enviadasEn)), todo = listas === 2, avance = `${listas} de 2 tareas listas`;
  const conTexto = Boolean(r.a || r.b), incompleta = !respuestaCompleta(r.a) || !respuestaCompleta(r.b);
  const titulo = todo ? `¡Listo, ${v.nombre}!` : v.momento === "terminada" ? "El plazo de la fase 2 ya terminó" : listas ? `Ya casi, ${v.nombre}` : `Hola, ${v.nombre}. Pasaste a la fase 2`;
  const bajada = todo ? "Tu prueba ya aparece como realizada y recibimos tus respuestas. Ahora falta el resultado: te escribiremos por correo para contarte si pasas a la entrevista."
    : v.momento === "terminada" ? (enviadasEn ? "Recibimos tus respuestas. Si ya hiciste la prueba, su resultado puede tardar en aparecer aquí." : "Ya no se pueden responder las preguntas ni hacer la prueba.")
    : prueba === "hecha" ? "Tu prueba ya aparece como realizada. Te falta responder las dos preguntas."
    : enviadasEn ? (prueba === "espera" ? "Recibimos tus respuestas. Estamos esperando el resultado de tu prueba." : "Recibimos tus respuestas. Te falta hacer la prueba.")
    : t("Ahora te faltan dos tareas. Puedes hacerlas en el orden que quieras.", "Ahora te faltan dos tareas. Podés hacerlas en el orden que quieras.");
  const barra = <div className="f2p-barra" aria-hidden="true"><div style={{ width: `${listas * 50}%` }} /></div>;
  const chipPrueba = { hecha: ["ok", "Realizada"], espera: ["info", "Esperando el resultado"], camino: ["info", "Acceso en camino"], pendiente: ["pend", "Pendiente"] }[prueba] as [string, string];
  const chipPreguntas: [string, string] = enviadasEn ? ["ok", "Enviadas"] : escribe && conTexto ? ["info", "En curso"] : ["pend", "Pendiente"];
  const acceso = v.acceso.estado === "enviado" ? v.acceso : null;
  const creds = acceso && abierta ? <Credenciales v={v} acceso={acceso} permiso={permiso} recargar={recargar} t={t} cuando={cuando} /> : null;

  return (
    <>
      <div className="f2p-col">
        {!red && !enviadasEn ? <div className="f2p-aviso mal" role="alert"><WifiOff /><div><b>{t("No tienes conexión", "No tenés conexión")}</b><div>Lo que {t("escribes", "escribís")} queda guardado en este dispositivo. No cierres esta página: se envía cuando vuelvas a tener internet y toques «Enviar respuestas».</div></div></div> : null}
        <section className="f2p-caja f2p-intro">
          {todo ? <CircleCheck className="f2p-bien" size={44} /> : null}
          <h1>{titulo}</h1><p>{bajada}</p>
          {todo || v.momento === "terminada" ? null : v.momento === "antes" ? (
            <div className="f2p-aviso tinte"><Clock /><div><b>La fase 2 empieza el {v.fechas.desde}</b><div>Desde ese día {t("puedes", "podés")} hacer las dos tareas. El plazo termina el {plazo(v.fechas)}.</div></div></div>
          ) : (
            <div className="f2p-aviso tinte"><Clock /><div><b>{t("Tienes", "Tenés")} hasta el {v.fechas.hasta} a las {v.fechas.hora}</b><div>Hora de Colombia. {v.fechas.aca ? `${v.fechas.aca}. ` : ""}{v.quedan}</div></div></div>
          )}
          <div className="f2p-movil"><b>{avance}</b>{barra}</div>
        </section>

        <section className="f2p-caja f2p-tarea" aria-labelledby="t-prueba">
          <span className={prueba === "hecha" ? "f2p-num ok" : "f2p-num"} aria-hidden="true">{prueba === "hecha" ? <Check /> : 1}</span>
          <div>
            <div className="f2p-titulo"><h2 id="t-prueba">{prueba === "hecha" ? "Prueba" : t("Haz la prueba", "Hacé la prueba")}</h2><span className={`f2p-chip ${chipPrueba[0]}`}>{chipPrueba[1]}</span></div>
            {prueba === "hecha" ? <p>Recibimos tu resultado el {cuando(v.pruebaRealizada!)} No {t("tienes", "tenés")} que hacer nada más en esta tarea.</p>
              : prueba === "camino" ? <p>{v.momento === "terminada" ? <>No alcanzamos a enviarte el acceso. Escríbenos a <Ayuda />.</> : <>Estamos creando tu usuario y tu contraseña. Te los enviaremos a <b>{v.correo}</b> cuando estén listos.{abierta && !enviadasEn ? ` Mientras tanto, ${t("puedes", "podés")} responder las dos preguntas.` : ""}</>}</p>
              : prueba === "espera" ? <>
                <p>Si ya la terminaste, no {t("tienes", "tenés")} que hacer nada más ni repetirla. Cuando recibamos tu resultado, aquí aparecerá como «Realizada». Puede tardar, porque llega desde otra plataforma.</p>{creds}
                {abierta && acceso ? <div className="f2p-acciones"><a className="f2p-btn txt" href={acceso.enlace} target="_blank" rel="noopener noreferrer" onClick={abrir}>Volver a abrir la prueba</a></div> : null}</>
              : <>
                <p>Dura 10 minutos y se hace de una sola vez, en otra página. {t("Busca", "Buscá")} un lugar tranquilo, con buena conexión.</p>{creds}
                {abierta && acceso ? <div className="f2p-acciones"><a className={escribe && !enviadasEn ? "f2p-btn ter" : "f2p-btn pri"} href={acceso.enlace} target="_blank" rel="noopener noreferrer" onClick={abrir}>Abrir la prueba<ExternalLink /></a><span>Se abre en otra pestaña</span></div> : null}</>}
          </div>
        </section>

        <section className="f2p-caja f2p-tarea" aria-labelledby="t-preguntas">
          <span className={enviadasEn ? "f2p-num ok" : "f2p-num"} aria-hidden="true">{enviadasEn ? <Check /> : 2}</span>
          <div>
            <div className="f2p-titulo"><h2 id="t-preguntas">{enviadasEn ? "Dos preguntas" : t("Responde dos preguntas", "Respondé dos preguntas")}</h2>{abierta || enviadasEn ? <span className={`f2p-chip ${chipPreguntas[0]}`}>{chipPreguntas[1]}</span> : null}</div>
            {enviadasEn ? <p>Las enviaste el {cuando(enviadasEn)} Ya no se pueden cambiar.</p>
              : v.momento === "antes" ? <p>Se abren el {v.fechas.desde}.</p>
              : v.momento === "terminada" ? <p>No las enviaste antes del cierre.</p>
              : !v.preguntas ? <p>Todavía no están listas. {t("Vuelve", "Volvé")} a esta página más tarde.</p>
              : !escribe ? <><p>Queremos conocerte mejor. {t("Escribe con tus propias palabras.", "Escribí con tus propias palabras.")}</p><div className="f2p-acciones"><button type="button" className="f2p-btn ter" onClick={() => setEscribe(true)}>Responder ahora</button></div></>
              : <>
                <div className="f2p-preguntas">{(["a", "b"] as const).map((k, i) => {
                  const largo = r[k].trim().length, lista = largo >= MIN_RESPUESTA;
                  return (
                    <div key={k}><label htmlFor={`p-${k}`}>{v.preguntas![i]}</label>
                      <textarea id={`p-${k}`} rows={6} maxLength={MAX_RESPUESTA} value={r[k]} disabled={enviando} aria-describedby={`c-${k}`} onChange={(e) => cambiar(k, e.target.value)} />
                      <div className="f2p-cuenta" id={`c-${k}`}><span className={lista ? "f2p-bien" : undefined}>{lista ? "Listo" : largo ? `Te ${MIN_RESPUESTA - largo === 1 ? "falta 1 carácter" : `faltan ${MIN_RESPUESTA - largo} caracteres`}` : `Mínimo ${MIN_RESPUESTA} caracteres`}</span><span>{r[k].length} de {MAX_RESPUESTA}</span></div></div>
                  );
                })}</div>
                <div className="f2p-guardado" role="status">{marca === "guardado" ? <><Check />Guardado</> : marca === "guardando" ? <><LoaderCircle className="f2p-giro" />Guardando…</> : marca === "dispositivo" ? <><Smartphone />Guardado en este dispositivo</> : null}</div>
                {error ? <div className="f2p-aviso mal" role="alert"><TriangleAlert /><div>{error}</div></div> : null}
                <div className="f2p-acciones"><button type="button" className="f2p-btn pri" disabled={incompleta || !red || enviando} onClick={() => void enviar()}>{enviando ? <LoaderCircle className="f2p-giro" /> : null}{enviando ? "Enviando…" : "Enviar respuestas"}</button><span>Después de enviarlas no se pueden cambiar</span></div>
              </>}
          </div>
        </section>
        {todo ? null : <p className="f2p-nota">Te avisamos el resultado de la fase a <b>{v.correo}</b>.</p>}
      </div>
      <aside className="f2p-lado">
        <div className="f2p-avance"><b>{avance}</b>{barra}{todo ? null : <p>{t("Necesitas", "Necesitás")} las dos tareas para pasar a evaluación.</p>}</div>
        <div className="f2p-ayuda"><b>¿{t("Tienes", "Tenés")} un problema?</b><span>Si la prueba no abre o se cerró sola, {t("escríbenos", "escribinos")} antes del cierre a <Ayuda />.</span><span>Nunca te pediremos pagos ni que nos digas tu contraseña.</span></div>
      </aside>
    </>
  );
}

type PropsCredenciales = { v: VistaFase2; acceso: Extract<Acceso, { estado: "enviado" }>; permiso: () => string; recargar: (callada?: boolean) => Promise<void>; t: (tu: string, vos: string) => string; cuando: (ms: number) => string };
/** Adónde se enviaron el usuario y la contraseña, y cómo pedirlos otra vez. */
function Credenciales({ v, acceso, permiso, recargar, t, cuando }: PropsCredenciales) {
  const [pidio, setPidio] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function pedirOtra() {
    if (Date.now() < acceso.otroDesde) return setError(`Los enviamos hace poco. Si no llegan, ${t("puedes", "podés")} pedirlos otra vez en ${MINUTOS_OTRO_ENVIO} minutos.`);
    setOcupado(true);
    setError("");
    const r = await pedir<{ acceso: Acceso }>("accesos", { token: permiso() });
    setOcupado(false);
    if (r.ok) { setPidio(true); return void recargar(true); }
    if (r.status === 410 || r.status === 409) return void recargar();
    setError(r.status === 429 ? "Ya los pediste varias veces. Mira tu correo y la carpeta de spam, o escríbenos." : "No pudimos enviarlos. Inténtalo otra vez en unos minutos.");
  }
  return (
    <div className="f2p-creds"><Mail /><div>
      <b>Tu usuario y tu contraseña están en tu correo</b>
      <p>Los enviamos a <b>{v.correo}</b> el {cuando(acceso.enviadoEn)} {t("Mira", "Mirá")} también la carpeta de spam.</p>
      {pidio ? <p className="f2p-camino" role="status"><CircleCheck />Listo, van en camino. Si no llegan, {t("puedes", "podés")} pedirlos de nuevo en {MINUTOS_OTRO_ENVIO} minutos.</p>
        : <button type="button" className="f2p-btn txt" disabled={ocupado} onClick={() => void pedirOtra()}>{ocupado ? "Enviando…" : "Enviármelos otra vez"}</button>}
      {error ? <p className="f2p-error" role="alert">{error}</p> : null}
      <p>¿Ya no {t("usas", "usás")} ese correo? {t("Escríbenos", "Escribinos")} a <Ayuda />.</p>
    </div></div>
  );
}
