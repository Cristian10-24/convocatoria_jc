// Simular y confirmar la fase 1.
import { formatoNumero } from "../fase1/config";
import type { Confirmable } from "../fase1/service";
import { BotonConfirmar, BotonSimular } from "./SimularConfirmar";

const n = (x: number) => formatoNumero.format(x);
export const Simular = ({ bloqueado, ...p }: { revision: number; bloqueado: boolean; otra?: boolean; principal?: boolean }) =>
  <BotonSimular fase={1} destino="/admin/seleccion/fase-1?paso=2" bloqueo={bloqueado ? "Agrega al menos un criterio activo" : null} {...p} />;

/** Filas comunes del resumen antes de confirmar. */
export function filasConfirmar(r: Omit<Confirmable, "paises">, textos: { evaluadas: string; pasan: string }): [string, string][] {
  const dif = r.pasan - r.estimado;
  return [
    [textos.evaluadas, n(r.total)], [textos.pasan, n(r.pasan)], ["No pasan", n(r.total - r.pasan)],
    ...(r.estimado ? [["Estimado", `${n(r.estimado)} (pasan ${dif ? `${n(Math.abs(dif))} ${dif > 0 ? "más" : "menos"}` : "los mismos"})`] as [string, string]] : []),
    ["Decisiones cambiadas a mano", n(r.aMano)],
  ];
}

type Props = { revision: number; resumen: Confirmable; version: number; regla: string; bloqueo: string | null; reintento: boolean };
export function ConfirmarFase1({ resumen, version, regla, ...p }: Props) {
  return <BotonConfirmar fase={1} {...p} paises={resumen.paises} bloqueados="Los criterios y las decisiones quedan bloqueados."
    filas={[...filasConfirmar(resumen, { evaluadas: "Inscritos evaluados", pasan: "Pasan a la fase 2" }), ["Criterios", `Versión ${version}`], ["Quiénes pasan", regla]]} />;
}
