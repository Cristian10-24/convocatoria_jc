// «Lo que verá el público»: resumen de la página del país, del formulario y del aviso de prórroga con los textos reales
// de cada estado. Siempre en claro, como el sitio.
import { aLocal, diaDe, faseDe, horaDe, instantes, type Programacion } from "@/shared/config/calendario";
import type { Etapa } from "@/shared/config/convocatoria";
import { NOMBRE_PAIS, type PaisSlug } from "@/shared/config/paises";

export type Pestana = "pagina" | "form" | "prorroga";
type Contenido = { marca: string; oscuro?: boolean; chip?: string; titulo: string; texto: string; boton?: string; apagado?: boolean };

function contenido(pais: PaisSlug, p: Programacion, etapa: Etapa, ver: Pestana, ahora: number): Contenido {
  const n = NOMBRE_PAIS[pais];
  const uy = pais === "uy";
  const fase = faseDe(p, pais, ahora);
  const dia = p.modo === "programada" && p.abre ? diaDe(p.abre) : "";
  const form = `Inscripción 2027 · ${n}`;
  if (ver === "prorroga" && p.prorroga) {
    const { prorrogaHasta } = instantes(p, pais);
    // El límite se muestra como lo calcula el formulario (las 11:59 p. m. son la medianoche).
    const hasta = prorrogaHasta ? aLocal(prorrogaHasta, pais) : p.prorroga;
    return { marca: form, titulo: "El plazo ya cerró.", texto: `Como ya habías empezado, ${uy ? "podés" : "puedes"} enviar tu inscripción hasta el ${diaDe(hasta)}, ${horaDe(hasta)} (hora de ${n}). Quien no había empezado ve el aviso de cerradas.` };
  }
  if (fase === "pausada") return { marca: ver === "pagina" ? `Página de ${n}` : form, chip: "Mantenimiento", titulo: `Estamos haciendo mejoras en ${n}.`, texto: "La inscripción vuelve en unos minutos. Si estabas llenando el formulario, tus respuestas siguen guardadas en este dispositivo.", boton: "Volver a intentar" };
  const cerrada = fase === "cerrada" || fase === "prorroga";
  if (ver === "pagina") {
    const texto = fase === "abierta" ? (uy ? `Las ${etapa} están abiertas.` : "Formando talento en las TIC, con beca del 100 %.")
      : cerrada ? `Las ${etapa} en ${n} ya cerraron.` : dia ? `Las ${etapa} en ${n} abren el ${dia}.${uy ? "" : " Con cuenta regresiva."}` : `Muy pronto abrimos las ${etapa} en ${n}.`;
    const boton = fase === "abierta" ? "Inscribirme" : uy ? "Ver requisitos" : cerrada ? "Entérate en redes de la próxima etapa" : "Avísame cuando abran";
    return { marca: `Página de ${n}`, oscuro: true, titulo: uy ? "¡Convertite en desarrollador de software desde cero y gratis!" : `Inscripciones 2027 · ${n}`, texto, boton, apagado: fase !== "abierta" };
  }
  if (fase === "abierta") return { marca: form, titulo: "El formulario está abierto", texto: `Cualquier persona puede empezar y enviar su inscripción.${p.cierra ? ` Se cierra solo el ${diaDe(p.cierra)}.` : ""}` };
  if (cerrada) return { marca: form, titulo: `Las ${etapa} en ${n} están cerradas`, texto: `Las ${etapa} de la cohorte 2027 ya terminaron. Si ya te inscribiste, tu inscripción sigue en revisión.` };
  return { marca: form, titulo: `Las ${etapa} en ${n} ${dia ? `abren el ${dia}` : "abren muy pronto"}`, texto: `El formulario de ${n} todavía no está abierto. En la página de la convocatoria ${uy ? "podés" : "puedes"} dejar tu correo para que te avisemos.`, boton: "Volver a la convocatoria", apagado: true };
}

export default function VistaPublica({ pais, programacion, etapa, ver, ahora }: { pais: PaisSlug; programacion: Programacion; etapa: Etapa; ver: Pestana; ahora: number }) {
  const c = contenido(pais, programacion, etapa, ver, ahora);
  return (
    <div className="p-previa">
      <div className="p-previa-marca"><img src="/logo-jc-redondo.webp" alt="" width={32} height={28} /><span>{c.marca}</span></div>
      <div className={c.oscuro ? "p-previa-cuerpo oscuro" : "p-previa-cuerpo"}>
        {c.chip ? <span className="p-previa-chip">{c.chip}</span> : null}
        <strong>{c.titulo}</strong>
        <p>{c.texto}</p>
        {c.boton ? <span className={c.apagado ? "p-previa-boton apagado" : "p-previa-boton"}>{c.boton}</span> : null}
      </div>
    </div>
  );
}
