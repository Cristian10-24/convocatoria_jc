"use client";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import Confirmacion from "@/shared/ui/panel/Confirmacion";
import type { TipoArchivo } from "../fase2/archivos";
import { enviarJson } from "./peticiones";

type Carga = { id: string; archivo: string; /** Personas que ya recibieron por correo estos accesos. */ avisadas?: number };
type Props = { tipo?: "accesos" | TipoArchivo; carga: Carga; alCerrar: () => void; alTerminar: (texto: string) => void };

const TEXTO: Record<NonNullable<Props["tipo"]>, { titulo: string; url: string; texto: (c: Carga) => string }> = {
  accesos: {
    titulo: "¿Deshacer la última importación de accesos?", url: "/api/admin/seleccion/accesos/deshacer",
    texto: (c) => `Quitamos los usuarios, contraseñas y enlaces que entraron con «${c.archivo}». Quien ya tenía acceso antes de ese archivo vuelve a tener el anterior, y los demás quedan sin acceso.${
      c.avisadas ? ` ${c.avisadas === 1 ? "Una persona ya recibió" : `${c.avisadas.toLocaleString("es", { useGrouping: "always" })} personas ya recibieron`} estos datos por correo: ese correo no se puede recoger.` : ""}`,
  },
  resultados: {
    titulo: "¿Deshacer la última importación de resultados?", url: "/api/admin/seleccion/fase-2/cargas/resultados/deshacer",
    texto: (c) => `Quitamos los puntajes que entraron con «${c.archivo}». Quien ya tenía puntaje antes vuelve a tener el anterior. A los demás, su página deja de mostrar la prueba como «Realizada».`,
  },
  valoraciones: {
    titulo: "¿Deshacer la última subida de valoraciones?", url: "/api/admin/seleccion/fase-2/cargas/valoraciones/deshacer",
    texto: (c) => `Quitamos lo que entró con «${c.archivo}». Las respuestas de las personas y lo que el equipo revisó a mano no cambian.`,
  },
};

export default function DeshacerCarga({ tipo = "accesos", carga, alCerrar, alTerminar }: Props) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const T = TEXTO[tipo];
  async function deshacer() {
    setOcupado(true);
    setError("");
    const mensaje = await enviarJson(T.url, "POST", { id: carga.id });
    setOcupado(false);
    if (mensaje) setError(mensaje);
    else alTerminar(`Deshiciste la importación de «${carga.archivo}».`);
  }
  return <Confirmacion titulo={T.titulo} peligro icono={<Undo2 />} boton="Deshacer importación" ocupado={ocupado} error={error || undefined} alConfirmar={() => void deshacer()} alCerrar={alCerrar} texto={T.texto(carga)} />;
}
