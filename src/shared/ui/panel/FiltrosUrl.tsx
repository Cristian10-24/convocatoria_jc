"use client";
// Filtros que quedan en la URL (se pueden compartir y Atrás funciona). El servidor los lee, revalida y aplica el
// alcance de la persona; aquí solo se arma la dirección. Al cambiar un filtro se vuelve a la página 1.
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition, type ComponentProps } from "react";
import BarraFiltros, { type ValoresFiltros } from "./BarraFiltros";

type Props = Omit<ComponentProps<typeof BarraFiltros>, "alCambiar" | "ocupado"> & { accion: string; /** Parámetros que no son filtros y se conservan. */ fijos?: Record<string, string> };

export default function FiltrosUrl({ accion, fijos, valores, ...resto }: Props) {
  const router = useRouter();
  const [ocupado, empezar] = useTransition();
  // Mientras responde el servidor se muestra lo que la persona eligió, no el valor anterior.
  const [actuales, setActuales] = useOptimistic(valores);
  const cambiar = (v: ValoresFiltros) => empezar(() => {
    setActuales(v);
    const p = new URLSearchParams(fijos);
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x);
    const q = p.toString();
    router.push(q ? `${accion}?${q}` : accion, { scroll: false });
  });
  return <BarraFiltros {...resto} valores={actuales} alCambiar={cambiar} ocupado={ocupado} />;
}
