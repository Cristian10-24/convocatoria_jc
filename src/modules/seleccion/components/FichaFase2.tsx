// Pestaña «Fase 2» de la ficha: el acceso, la prueba, las preguntas y lo que respondió. No muestra usuario ni contraseña.
import { CircleAlert, CircleCheck, CircleX, Clock } from "lucide-react";
import { formatoNumero } from "../fase1/config";
import type { Recorrido } from "../recorrido";
import "./fase2.css";

type Tono = "ok" | "mal" | "alerta";
const ICONO = { ok: CircleCheck, mal: CircleX, alerta: CircleAlert };

export default function FichaFase2({ fase2: d, ciudad }: { fase2: NonNullable<Recorrido["fase2"]>; ciudad: string }) {
  const n = (x: number) => formatoNumero.format(x), v = d.valoracion;
  const tarjetas: { nombre: string; valor: string; detalle: string; tono: Tono }[] = [
    d.correo ? { nombre: "Acceso a la prueba", valor: "Con acceso", detalle: d.correoAcceso?.estado === "enviado" ? "Usuario y contraseña enviados solo por correo." : d.correoAcceso ? "El correo con el acceso no salió." : "Falta enviarle el correo.", tono: d.correoAcceso?.estado === "enviado" ? "ok" : d.correoAcceso ? "mal" : "alerta" }
      : { nombre: "Acceso a la prueba", valor: "Sin acceso", detalle: "Todavía no se ha creado.", tono: "alerta" },
    d.puntos === null ? { nombre: "Prueba", valor: "Sin resultado", detalle: "No aparece en los resultados importados.", tono: "alerta" }
      : { nombre: "Prueba", valor: `${n(d.puntos)} de 100 puntos`, detalle: d.minimo === null ? "Todavía no hay un puntaje mínimo." : `Mínimo en ${ciudad}: ${n(d.minimo)}.`, tono: d.minimo !== null && d.puntos < d.minimo ? "mal" : "ok" },
    !d.respuestas ? { nombre: "Preguntas", valor: "Sin responder", detalle: "Faltan las dos respuestas.", tono: "alerta" }
      : !v ? { nombre: "Preguntas", valor: "Sin revisar", detalle: "Respondió las dos. Falta revisarlas.", tono: "alerta" }
        : { nombre: "Preguntas", valor: v.cumple ? "Cumple" : "No cumple", detalle: [v.motivo ? `${v.motivo.replace(/\.$/, "")}.` : "", v.via === "mano" ? `Revisado a mano por ${v.por}.` : "Valoración subida con archivo."].filter(Boolean).join(" "), tono: v.cumple ? "ok" : "mal" },
  ];
  return (
    <>
      <div className="f2-ficha">
        {tarjetas.map((t) => {
          const Icono = t.tono === "alerta" && t.valor === "Sin revisar" ? Clock : ICONO[t.tono];
          return <div key={t.nombre} className={t.tono}><span>{t.nombre}</span><b><Icono />{t.valor}</b><span>{t.detalle}</span></div>;
        })}
      </div>
      {d.respuestas?.map((r, i) => <section key={i} className="f2-ficha-r"><h3 className="h-caja">{r.pregunta}</h3><p>{r.texto}</p></section>)}
    </>
  );
}
