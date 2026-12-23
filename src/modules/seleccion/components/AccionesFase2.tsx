// Simular y confirmar la fase 2.
import type { Confirmable2 } from "../fase2/service";
import { filasConfirmar } from "./AccionesFase1";
import { BotonConfirmar, BotonSimular } from "./SimularConfirmar";

export const SimularFase2 = ({ sinRegla, ...p }: { revision: number; sinRegla: boolean; otra?: boolean; principal?: boolean }) =>
  <BotonSimular fase={2} destino="/admin/seleccion/fase-2?vista=simulacion" bloqueo={sinRegla ? "Primero define quiénes pasan a entrevista" : null} {...p} />;

type Props = { revision: number; resumen: Confirmable2; version: number; regla: string; bloqueo: string | null; reintento: boolean };
export function ConfirmarFase2({ resumen, version, regla, ...p }: Props) {
  return <BotonConfirmar fase={2} {...p} paises={resumen.paises} bloqueados="Los puntajes, las valoraciones y las decisiones quedan bloqueados."
    filas={[...filasConfirmar(resumen, { evaluadas: "Personas en la fase 2", pasan: "Pasan a entrevista" }), ["Regla", `Versión ${version}`], ["Quiénes pasan", regla]]} />;
}
