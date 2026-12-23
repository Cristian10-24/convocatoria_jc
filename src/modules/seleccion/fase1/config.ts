// Fase 1: límites y textos. Los usan la pantalla y el servidor.

export const MAX_CRITERIOS = 30;
export const MIN_MOTIVO = 10;
export const TAM_PAGINA_FASE1 = 50;
export const PASOS_FASE1 = ["Criterios", "Simulación", "Resultado"] as const;

export const formatoNumero = new Intl.NumberFormat("es", { useGrouping: "always", maximumFractionDigits: 1 });
export const cuantas = (n: number): string => `${formatoNumero.format(n)} ${n === 1 ? "persona" : "personas"}`;
