"use client";
// Las páginas públicas son estáticas y se rehacen solas cada 20 segundos, pero solo cuando alguien las visita: la primera
// visita después de un cambio todavía recibe la anterior. Al abrir, esta pieza compara lo que muestra la página con el
// estado real del país. Si no coinciden, pide la página por detrás hasta que salga la nueva y entonces recarga una sola
// vez. También revisa en el momento de una apertura programada. No se ve y, si algo falla, no hace nada: el servidor
// decide igual en cada envío.
import { useEffect } from "react";
import type { PaisSlug } from "@/shared/config/paises";

const RUTA = "/api/convocatoria/estado";
const CLAVE = "convocatoria:recarga";
/** 9 intentos cada 5 segundos cubren de sobra los 20 que puede tardar la página en rehacerse. */
const ESPERA_MS = 5_000;
const MAX_INTENTOS = 9;
/** setTimeout no admite esperas de más de 24,8 días. */
const MAX_ESPERA = 2_000_000_000;

const marca = (pais: string, huella: string) => `${pais}=${huella};`;

/** Recarga una sola vez por cada estado nuevo: pase lo que pase, la página no queda recargando sin fin. */
function recargar(objetivo: string) {
  try {
    if (sessionStorage.getItem(CLAVE) === objetivo) return;
    sessionStorage.setItem(CLAVE, objetivo);
  } catch {
    return; // sin almacenamiento no se puede llevar la cuenta: mejor no recargar
  }
  window.location.reload();
}

export default function EstadoAlDia({ huellas, abreEn }: { huellas: Partial<Record<PaisSlug, string>>; abreEn?: number }) {
  const mostrado = Object.entries(huellas).map(([p, h]) => marca(p, h)).join("");
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    let vivo = true;
    const paises = mostrado.split(";").filter(Boolean).map((x) => x.split("=")[0]!);
    const esperarNueva = async (objetivo: string, intento: number) => {
      const html = await fetch(window.location.pathname, { cache: "no-store" }).then((r) => (r.ok ? r.text() : ""), () => "");
      if (!vivo) return;
      if (html.includes(`data-estado="${objetivo}"`)) return recargar(objetivo);
      if (intento < MAX_INTENTOS) espera = setTimeout(() => void esperarNueva(objetivo, intento + 1), ESPERA_MS);
    };
    const revisar = async () => {
      try {
        const r = await fetch(RUTA);
        if (!r.ok) return;
        const real = (await r.json()) as Record<string, string>;
        const objetivo = paises.map((p) => marca(p, real[p] ?? "")).join("");
        if (!vivo) return;
        if (objetivo !== mostrado) return void esperarNueva(objetivo, 1);
        sessionStorage.removeItem(CLAVE);
      } catch {
        /* sin conexión: la página se queda como está */
      }
    };
    void revisar();
    const falta = abreEn ? abreEn - Date.now() : 0;
    // El estado se guarda 10 segundos en la red: se pregunta cuando ya venció, con algo de azar para que no lleguen todos
    // a la vez.
    const apertura = falta > 0 && falta < MAX_ESPERA ? setTimeout(() => void revisar(), falta + 11_000 + Math.random() * 5000) : undefined;
    return () => {
      vivo = false;
      clearTimeout(espera);
      clearTimeout(apertura);
    };
  }, [mostrado, abreEn]);
  return <span hidden data-estado={mostrado} />;
}
