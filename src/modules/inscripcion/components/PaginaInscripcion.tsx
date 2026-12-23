// Página del formulario de un país (componente de servidor, estática). Carga SOLO la definición de ese país y se
// la pasa al formulario, que es único. Según el estado del país (`config`, se rehace cada 20 segundos) muestra el
// formulario, "muy pronto", "cerradas" o mantenimiento. La API vuelve a revisar el estado en cada envío, así que un HTML viejo en
// caché no permite inscribirse fuera de plazo.
import type { Metadata } from "next";
import { aLocal, diaDe } from "@/shared/config/calendario";
import { estadoConvocatoria, etapaDe, huellaDe, leerConfigEntorno, plazoConvocatoria, type Configuracion } from "@/shared/config/convocatoria";
import { entorno } from "@/shared/config/env";
import { CODIGO_MEDICION, NOMBRE_PAIS, PAISES, SEGMENTO_URL, type PaisSlug } from "@/shared/config/paises";
import Bandera from "@/shared/ui/Bandera";
import EstadoAlDia from "@/shared/ui/EstadoAlDia";
import Icono from "@/shared/ui/Icono";
import PantallaSistema from "@/shared/ui/PantallaSistema";
import ProveedorMovimiento from "@/shared/ui/ProveedorMovimiento";
import BotonPreferencias from "@/shared/medicion/BotonPreferencias";
import { IU } from "../config/interfaz";
import { plantilla, txt } from "../config/textos";
import { definicionDePagina } from "../formulario/almacen";
import { Cerradas } from "./Formulario";
import FormularioCliente from "./FormularioCliente";
import { Bienvenida } from "./PasoInicio";
import EnlacePais from "./EnlacePais";
import "./formulario.css";

const anioDe = (convocatoria: string) => /(\d{4})/.exec(convocatoria)?.[1] ?? "";

export function metadataInscripcion(pais: PaisSlug | null): Metadata {
  const anio = anioDe(entorno().CONVOCATORIA_ID);
  return {
    title: pais ? `Inscripción · Jóvenes creaTIvos ${anio} · ${NOMBRE_PAIS[pais]}` : `Inscripción · Jóvenes creaTIvos ${anio}`,
    description: pais ? `Formulario de inscripción a Jóvenes creaTIvos en ${NOMBRE_PAIS[pais]}.` : "Formulario de inscripción a Jóvenes creaTIvos.",
    robots: { index: false, follow: false },
  };
}

/** Encabezado de las pantallas sin formulario (muy pronto, cerradas, paso 0). */
function Cabecera({ anio, pais, volver, sobre }: { anio: string; pais?: PaisSlug; volver: string; sobre?: string }) {
  return (
    <header className="fh">
      <div className="wrap fw">
        <div className="fh-marca">
          <a href={volver} className="foco" style={{ display: "block", flex: "none" }} aria-label={IU.volver}><img className="fh-logo" src="/logo-jc-redondo.webp" alt="Jóvenes creaTIvos" width={58} height={52} /></a>
          <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
            <span className="fh-t">{plantilla(IU.titulo, { anio })}</span>
            {pais ? <span className="fh-s"><span className="bd"><Bandera pais={pais} /></span>{NOMBRE_PAIS[pais]}</span> : null}
          </span>
        </div>
        {sobre ? (
          <a className="fh-sobre" href={volver} target="_blank" rel="noopener">{sobre}<Icono nombre="externo" tam={16} /><span className="solo-lector"> {IU.pestanaNueva}</span></a>
        ) : <a className="btn btn-ter btn-sm" href={volver} aria-label={IU.volver}><Icono nombre="flecha-atras" tam={20} /><span className="vt">{IU.volver}</span></a>}
      </div>
    </header>
  );
}

export default async function PaginaInscripcion({ pais, config = leerConfigEntorno() }: { pais: PaisSlug; config?: Configuracion }) {
  const env = entorno();
  const anio = anioDe(env.CONVOCATORIA_ID);
  const rutaLanding = `/${SEGMENTO_URL[pais]}`;
  const { estado } = estadoConvocatoria(pais, { entorno: config });
  const { fase, abreEn } = plazoConvocatoria(pais, { entorno: config });
  const etapa = etapaDe(pais, config);
  const alDia = <EstadoAlDia huellas={{ [pais]: huellaDe(pais, config) }} abreEn={abreEn} />;

  if (estado === "mantenimiento") return <>{alDia}<PantallaSistema tipo="mantenimiento" pais={NOMBRE_PAIS[pais]} inicio={rutaLanding} /></>;

  // Si la definición de este país no carga, solo este país muestra el aviso (ya quedó en el log).
  const def = await definicionDePagina(pais);
  if (!def) return <PantallaSistema tipo="error" pais={NOMBRE_PAIS[pais]} inicio={rutaLanding} />;

  // En la prórroga del cierre también va el formulario: el servidor le dice a cada persona si todavía puede enviar.
  const recibe = estado === "abierta" || fase === "prorroga";
  if (recibe && def.config.habilitado) {
    // Mientras llega el JavaScript del formulario se ve, ya en el HTML, el encabezado con el país y el título del
    // primer paso (antes era un esqueleto vacío): la página muestra contenido real desde el primer pintado.
    // El formulario lo oculta al montarse (clase f-listo en <html>).
    return (
      <>
        {alDia}
        <div id="f-espera" className={def.inicio ? "jc fpg p1" : "jc fpg"} data-pais={CODIGO_MEDICION[pais]}>
          <Cabecera anio={anio} pais={pais} volver={rutaLanding} sobre={def.inicio?.sobrePrograma} />
          {def.inicio ? (
            // La misma barra del formulario (paso 1, 0 %), para que nada salte al montarse.
            <div className="wrap fw fprog" aria-hidden="true">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, fontSize: 14 }}>
                <span style={{ fontWeight: 700 }}>{plantilla(IU.progreso, { n: 1, pct: 0 })}</span>
                <span style={{ color: "hsl(231.9 20.2% 41.8%)" }}>{txt(def.pasos[0]!.corto, def.config.trato)}</span>
              </div>
              <div className="fprog-b"><div style={{ transform: "scaleX(0.03)" }} /></div>
            </div>
          ) : null}
          <div className="wrap fw fcol">
            {def.inicio ? (
              // Paso 1 rediseñado: la bienvenida ya va en el HTML (es lo primero que se ve y no espera al JavaScript).
              <div className="fcard fesq" role="status" aria-label={IU.cargando}>
                <div aria-hidden="true"><Bienvenida inicio={def.inicio} espera /></div>
                <i />
              </div>
            ) : (
              <div className="fcard fesq" role="status" aria-label={IU.cargando}>
                <p className="ft" aria-hidden="true">{txt(def.pasos[0]!.titulo, def.config.trato)}</p>
                <i /><i /><i />
              </div>
            )}
          </div>
        </div>
        <ProveedorMovimiento>
          <FormularioCliente def={def} anio={anio} claveTurnstile={env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} rutaLanding={rutaLanding} paisMed={CODIGO_MEDICION[pais]} etapa={etapa} />
        </ProveedorMovimiento>
      </>
    );
  }

  return (
    <div className="jc fpg" data-pais={CODIGO_MEDICION[pais]}>
      {alDia}
      <Cabecera anio={anio} pais={pais} volver={rutaLanding} />
      <main className="wrap fw fcol" style={{ justifyContent: "center" }}>
        {estado === "cerrada" ? (
          <Cerradas def={def} anio={anio} rutaLanding={rutaLanding} etapa={etapa} />
        ) : (
          <section className="fcard centro" style={{ alignItems: "flex-start", textAlign: "left" }} aria-labelledby="t-pronto">
            <span style={{ width: 64, height: 64, borderRadius: "50%", background: "hsl(218.8 68% 95.1%)", color: "hsl(221.2 71.2% 42.2%)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="reloj" tam={30} /></span>
            <h1 id="t-pronto" className="ft">{abreEn ? plantilla(IU.pronto.tituloFecha, { pais: def.config.nombre, etapa, fecha: diaDe(aLocal(abreEn, pais)) }) : plantilla(IU.pronto.titulo, { pais: def.config.nombre, etapa })}</h1>
            <p className="fs" style={{ margin: 0 }}>{plantilla(txt(IU.pronto.cuerpo, def.config.trato), { pais: def.config.nombre })}</p>
            <a className="btn btn-sec btn-lg" href={rutaLanding}>{IU.volver}</a>
          </section>
        )}
        <p className="f-legal"><a href="/privacidad">Política de privacidad</a><BotonPreferencias className="f-legal-btn" /></p>
      </main>
    </div>
  );
}

/**
 * Paso 0 (/inscripcion): elegir país. Solo enlaza a la página de cada país; no carga ninguna definición, así que
 * no depende de ningún país en particular. Un país que no está abierto se muestra con su estado y lleva a su landing.
 */
export function PaginaPaises({ config = leerConfigEntorno() }: { config?: Configuracion }) {
  const anio = anioDe(entorno().CONVOCATORIA_ID);
  const orden: PaisSlug[] = ["col", "ecu", "pan", "uy"];
  return (
    <div className="jc fpg" data-pais="sin_definir">
      <EstadoAlDia huellas={Object.fromEntries(orden.map((p) => [p, huellaDe(p, config)]))} />
      <Cabecera anio={anio} volver="/" />
      <div className="wrap fw fprog">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, fontSize: 14 }}>
          <span style={{ fontWeight: 700 }}>{IU.paso0.progreso}</span>
        </div>
        <div className="fprog-b" role="progressbar" aria-label={IU.progresoAria} aria-valuemin={0} aria-valuemax={9} aria-valuenow={0}><div style={{ transform: "scaleX(0.03)" }} /></div>
      </div>
      <div className="wrap fw fcol">
        <main className="fcard entra">
          <h1 className="ft">{IU.paso0.titulo}</h1>
          <p className="fs">{IU.paso0.descripcion}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 28 }}>
            {orden.filter((p) => PAISES.includes(p)).map((p) => {
              const { estado } = estadoConvocatoria(p, { entorno: config });
              const { abreEn } = plazoConvocatoria(p, { entorno: config });
              const abierta = estado === "abierta";
              return (
                <EnlacePais key={p} href={abierta ? `/inscripcion/${SEGMENTO_URL[p]}` : `/${SEGMENTO_URL[p]}`} conOrigen={abierta} paisMed={CODIGO_MEDICION[p]}>
                  <span className="bd"><Bandera pais={p} /></span>
                  <span>{NOMBRE_PAIS[p]}{abierta ? null : <small>{abreEn ? plantilla(IU.paso0.abreEl, { fecha: diaDe(aLocal(abreEn, p)) }) : IU.paso0.estado[estado]}</small>}</span>
                  <Icono nombre="flecha" clase="fl" />
                </EnlacePais>
              );
            })}
          </div>
          <p className="ayuda" style={{ marginTop: 16 }}>{IU.paso0.ayuda}</p>
          <p className="f-legal"><a href="/privacidad">Política de privacidad</a><BotonPreferencias className="f-legal-btn" /></p>
        </main>
        <aside className="lado" aria-label={IU.tuInscripcion}>
          <div className="lado-i">
            <span><Icono nombre="birrete" /><span><strong>{IU.lateral.gratis}</strong> {IU.lateral.gratisTexto}</span></span>
            <span><Icono nombre="escudo" /><span>{IU.lateral.confidencial}</span></span>
          </div>
        </aside>
      </div>
    </div>
  );
}
