// Campos que comparten los filtros del panel (inicio, inscritos, incompletas y embudo). Solo ofrecen los países del alcance.
import { NOMBRE_PAIS } from "@/shared/config/paises";
import type { CampoFiltro } from "@/shared/ui/panel/BarraFiltros";
import type { Formularios } from "../../formulario/versiones";
import { ciudadesDelPais, todasLasSedes } from "../../schema";
import type { AlcancePanel } from "../../panel/filtros";

export function campoPais(alcance: AlcancePanel): CampoFiltro {
  // Con un solo país no hay nada que elegir: sin opciones, el campo no se muestra.
  const paises = alcance.paises.length > 1 ? alcance.paises : [];
  return { nombre: "pais", etiqueta: "País", tipo: "lista", opciones: paises.map((p) => ({ id: p, nombre: NOMBRE_PAIS[p] })) };
}

/** También las sedes que ya no se ofrecen: puede haber personas inscritas en ellas. */
export function campoSede(alcance: AlcancePanel, formularios: Formularios): CampoFiltro {
  return {
    nombre: "sede", etiqueta: "Sede", tipo: "lista", depende: "pais",
    opciones: alcance.paises.flatMap((p) => todasLasSedes(formularios.actual(p)).map((s) => ({ id: s.id, nombre: s.nombre, grupo: p }))),
  };
}

export function campoCiudad(alcance: AlcancePanel, formularios: Formularios): CampoFiltro {
  const ciudades = [...new Set(alcance.paises.flatMap((p) => [...ciudadesDelPais(formularios.actual(p)), ...(formularios.actual(p).config.ciudadesAnteriores ?? [])].map((c) => c.ciudad)))].sort((a, b) => a.localeCompare(b, "es"));
  return { nombre: "ciudad", etiqueta: "Ciudad", tipo: "texto", sugerencias: ciudades };
}

export const camposFecha = (desde = "Desde", hasta = "Hasta"): CampoFiltro[] => [
  { nombre: "desde", etiqueta: desde, tipo: "fecha" },
  { nombre: "hasta", etiqueta: hasta, tipo: "fecha" },
];
