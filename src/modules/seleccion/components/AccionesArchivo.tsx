"use client";
// Subir los resultados o las valoraciones, y deshacer la última importación.
import { CircleCheck, Undo2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import MenuAcciones from "@/shared/ui/panel/MenuAcciones";
import type { TipoArchivo } from "../fase2/archivos";
import DeshacerCarga from "./DeshacerCarga";

const TEXTO: Record<TipoArchivo, { subir: string; menu: string }> = {
  resultados: { subir: "Importar resultados", menu: "Más acciones de los resultados" },
  valoraciones: { subir: "Subir valoraciones", menu: "Más acciones de las preguntas" },
};
export default function AccionesArchivo({ tipo, ultima, principal }: { tipo: TipoArchivo; ultima: { id: string; archivo: string } | null; principal: boolean }) {
  const router = useRouter();
  const [deshacer, setDeshacer] = useState(false);
  const [listo, setListo] = useState("");
  const T = TEXTO[tipo];
  return (
    <>
      <Link className={principal ? "btn btn-primario" : "btn btn-borde"} href={`/admin/seleccion/fase-2/${tipo}`}><Upload />{T.subir}</Link>
      {ultima ? <MenuAcciones etiqueta={T.menu} acciones={[{ texto: "Deshacer última importación", icono: <Undo2 />, peligro: true, hacer: () => { setListo(""); setDeshacer(true); } }]} /> : null}
      {listo ? <div className="aviso-panel ok f1-ancho" role="status"><CircleCheck /><div className="aviso-panel-texto"><span>{listo}</span></div></div> : null}
      {deshacer && ultima ? <DeshacerCarga tipo={tipo} carga={ultima} alCerrar={() => setDeshacer(false)} alTerminar={(t) => { setDeshacer(false); setListo(t); router.refresh(); }} /> : null}
    </>
  );
}
