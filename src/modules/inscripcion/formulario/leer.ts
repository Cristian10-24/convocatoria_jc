// Los formularios publicados, con las ciudades de hoy, listos para que el panel lea las respuestas.
import "server-only";
import { leerCiudades } from "../ciudades/almacen";
import { publicadas } from "./almacen";
import { armarFormularios, type Formularios } from "./versiones";

export const leerFormularios = async (): Promise<Formularios> => armarFormularios(...(await Promise.all([publicadas(), leerCiudades()])));
