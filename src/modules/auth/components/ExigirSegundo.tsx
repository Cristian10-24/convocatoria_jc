"use client";
// Pedir el segundo paso a todo el equipo. Muestra cuántas personas ya lo tienen antes de decidir.
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import { RUTA_CUENTA } from "../config/acceso";
import type { AvisoUsuario } from "./EditorUsuario";
import { pedirSegundo } from "./pedirSegundo";
import "./segundo.css";

type Props = { obligatorio: boolean; activos: number; total: number; yoLoTengo: boolean; alTerminar: (a: AvisoUsuario) => void };

export default function ExigirSegundo({ obligatorio, activos, total, yoLoTengo, alTerminar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const faltan = total - activos;

  async function confirmar() {
    setOcupado(true);
    setError("");
    const r = await pedirSegundo("/api/admin/usuarios/segundo", { exigir: !obligatorio }, "PUT");
    setOcupado(false);
    if (!r.ok) return setError(r.mensaje ?? "No se pudo guardar. Intenta otra vez.");
    setAbierto(false);
    alTerminar({ tipo: "ok", texto: obligatorio ? "El segundo paso ya no es obligatorio." : "El segundo paso es obligatorio para todo el equipo." });
  }

  return (
    <section className="caja sp-exigir" aria-labelledby="sp-exigir">
      <div>
        <h2 id="sp-exigir" className="h-caja">Segundo paso al entrar: {obligatorio ? "obligatorio" : "opcional"}</h2>
        <p>
          {activos} de {total} {total === 1 ? "usuario activo lo tiene" : "usuarios activos lo tienen"}.{" "}
          {obligatorio ? "Quien falta lo activa la próxima vez que entre." : yoLoTengo ? "Puedes pedirlo a todo el equipo." : <>Para pedirlo a todos, primero activa el tuyo en <Link href={RUTA_CUENTA}>Mi cuenta</Link>.</>}
        </p>
      </div>
      {obligatorio || yoLoTengo ? <button type="button" className="btn btn-borde" onClick={() => setAbierto(true)}><ShieldCheck />{obligatorio ? "Dejarlo opcional" : "Pedirlo a todos"}</button> : null}
      {abierto ? (
        <Confirmacion titulo={obligatorio ? "¿Dejar el segundo paso como opcional?" : "¿Pedir el segundo paso a todo el equipo?"} peligro={obligatorio}
          texto={obligatorio ? "Cada persona podrá quitarlo. Quien ya lo tiene lo conserva." : faltan === 0 ? "Todos lo tienen ya. Quien entre después deberá activarlo." : faltan === 1 ? "A 1 persona le falta: el panel le pedirá activarlo antes de seguir, también si está trabajando ahora." : `A ${faltan} personas les falta: el panel les pedirá activarlo antes de seguir, también si están trabajando ahora.`}
          boton={obligatorio ? "Dejarlo opcional" : "Pedirlo a todos"} icono={<ShieldCheck />} ocupado={ocupado} error={error} alConfirmar={confirmar} alCerrar={() => setAbierto(false)} />
      ) : null}
    </section>
  );
}
