// Conecta «Formulario» con los criterios de la fase 1 (un módulo no importa de otro: se unen aquí, en `app`).
import "server-only";
import type { Criterios } from "@/modules/inscripcion/formulario/service";
import { leerFase1 } from "@/modules/seleccion/fase1/repository";

export const criterios: Criterios = async () => (await leerFase1()).criterios.map((k) => ({ pregunta: k.pregunta, nombre: k.nombre }));
