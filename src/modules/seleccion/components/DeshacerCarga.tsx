"use client";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import type { Carga } from "../accesos/service";
import { textoError } from "./peticiones";

type Props = { carga: Pick<Carga, "id" | "archivo">; alCerrar: () => void; alTerminar: (texto: string) => void };

export default function DeshacerCarga({ carga, alCerrar, alTerminar }: Props) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function deshacer() {
    setOcupado(true);
    setError("");
    const status = await fetch("/api/admin/seleccion/accesos/deshacer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: carga.id }), credentials: "same-origin" }).then((r) => r.status, () => 0);
    setOcupado(false);
    if (status === 200) alTerminar(`Deshiciste la importación de «${carga.archivo}».`);
    else setError(status === 409 ? "Los accesos cambiaron mientras tanto y no deshicimos nada. Recarga la página para ver cómo están." : textoError(status));
  }
  return (
    <Confirmacion titulo="¿Deshacer la última importación de accesos?" peligro icono={<Undo2 />} boton="Deshacer importación" ocupado={ocupado} error={error || undefined} alConfirmar={() => void deshacer()} alCerrar={alCerrar}
      texto={`Quitamos los usuarios, contraseñas y enlaces que entraron con «${carga.archivo}». Quien ya tenía acceso antes de ese archivo vuelve a tener el anterior, y los demás quedan sin acceso.`} />
  );
}
