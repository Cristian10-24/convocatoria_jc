"use client";
// /admin/jurado: las jornadas de quien tiene la sesión. Al abrirla también se envía lo que hubiera quedado en el equipo.
import { CalendarDays, CloudUpload, Table2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cuantas, diaLargo, enumerar, horaLegible, mayuscula, NOMBRE_PUESTO, nombrePanel, RUTA_JURADO } from "../config";
import { enviarSobrantes } from "../cola";
import type { MiJornada } from "../jurado";
import { almacenLocal, enviarJurado } from "./useMesa";

export default function MisJornadas({ jornadas, yo }: { jornadas: MiJornada[]; yo: string }) {
  const [aviso, setAviso] = useState("");
  useEffect(() => {
    const a = almacenLocal();
    if (!a) return;
    const enviar = async () => {
      const { enviados, quedan } = await enviarSobrantes(yo, a, enviarJurado).catch(() => ({ enviados: 0, quedan: 0 }));
      if (quedan) setAviso(`${cuantas(quedan, "cambio sigue", "cambios siguen")} guardado${quedan === 1 ? "" : "s"} en este equipo. Se envían cuando vuelva la conexión.`);
      else if (enviados) setAviso(`Enviamos ${cuantas(enviados, "cambio que había", "cambios que habían")} quedado en este equipo.`);
    };
    void enviar();
    window.addEventListener("online", enviar);
    return () => window.removeEventListener("online", enviar);
  }, [yo]);
  return (
    <main className="en-jlista"><h1>Mis jornadas</h1>
      {aviso ? <div className="aviso-info" role="status"><CloudUpload /><span>{aviso}</span></div> : null}
      {jornadas.length ? <section className="caja" aria-label="Mis jornadas"><ul>{jornadas.map((j) => (
        <li key={j.n} className={j.hoy ? "hoy" : undefined}><div><b>{j.codigo} · {nombrePanel(j.p)}</b><span>{NOMBRE_PUESTO[j.puesto]} · {enumerar(j.ciudades)}</span><span className="en-suave">{mayuscula(diaLargo(j.dia))}, {horaLegible(j.de)} a {horaLegible(j.a)}</span></div>
          {j.atrasada ? <span className="chip c-alerta">Sin terminar</span> : j.terminada ? <span className="chip c-si">Terminada</span> : null}
          <Link className={j.hoy || j.atrasada ? "btn btn-primario" : "btn btn-borde"} href={`${RUTA_JURADO}/${j.n}`} aria-label={`${j.abre ? "Abrir mi tabla" : "Ver mi tabla"}, ${j.codigo}`}><Table2 />{j.abre ? "Abrir mi tabla" : "Ver mi tabla"}</Link></li>))}</ul></section>
        : <section className="caja"><div className="estado"><CalendarDays /><h2 className="h-caja">No tienes jornadas por delante</h2><p className="t-vacio">Cuando te asignen a un panel, aparece aquí.</p></div></section>}
    </main>
  );
}
