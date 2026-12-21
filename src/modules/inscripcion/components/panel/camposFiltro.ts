// Campos que comparten los filtros del panel (inicio, inscritos, incompletas y embudo). Solo ofrecen los países del alcance.
import { NOMBRE_PAIS } from "@/shared/config/paises";
import type { CampoFiltro } from "@/shared/ui/panel/BarraFiltros";
import { CONFIG_PAISES } from "../../config/paises";
import type { AlcancePanel } from "../../panel/filtros";

export function campoPais(alcance: AlcancePanel): CampoFiltro {
  // Con un solo país no hay nada que elegir: sin opciones, el campo no se muestra.
  const paises = alcance.paises.length > 1 ? alcance.paises : [];
  return { nombre: "pais", etiqueta: "País", tipo: "lista", opciones: paises.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) };
}

/** `soloReales`: sin las opciones que no son una sede (las usan los borradores y el seguimiento). */
export function campoSede(alcance: AlcancePanel, soloReales = false): CampoFiltro {
  return {
    nombre: "sede", etiqueta: "Sede", tipo: "lista", depende: "pais",
    opciones: alcance.paises.flatMap((p) => CONFIG_PAISES[p].sedes.filter((s) => !soloReales || !s.sede).map((s) => ({ id: s.id, nombre: s.nombre, grupo: p }))),
  };
}

export function campoCiudad(alcance: AlcancePanel): CampoFiltro {
  const ciudades = [...new Set(alcance.paises.flatMap((p) => CONFIG_PAISES[p].sedes.flatMap((s) => s.ciudades)))].sort((a, b) => a.localeCompare(b, "es"));
  return { nombre: "ciudad", etiqueta: "Ciudad", tipo: "texto", sugerencias: ciudades };
}

export const camposFecha = (desde = "Desde", hasta = "Hasta"): CampoFiltro[] => [
  { nombre: "desde", etiqueta: desde, tipo: "fecha" },
  { nombre: "hasta", etiqueta: hasta, tipo: "fecha" },
];
