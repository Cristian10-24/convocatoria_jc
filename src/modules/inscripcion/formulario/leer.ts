// Los formularios publicados, listos para que el panel lea las respuestas.
import "server-only";
import { publicadas } from "./almacen";
import { armarFormularios, type Formularios } from "./versiones";

export const leerFormularios = async (): Promise<Formularios> => armarFormularios(await publicadas());
