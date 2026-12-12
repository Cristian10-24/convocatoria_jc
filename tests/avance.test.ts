// Avance del formulario en el dispositivo: guardar y restaurar (sin datos sociodemográficos), vencimiento de 7 días,
// borrado al enviar, migración del formato anterior, paso al que lleva retomar y retorno desde /privacidad.
import { describe, expect, it } from "vitest";
import { borrarAvance, CAMPOS_SENSIBLES, enUsoEnEstaPestana, guardarAvance, leerAvance, marcarEnUso, nuevoIdBorrador } from "@/modules/inscripcion/borrador";
import { pasoParaRetomar } from "@/modules/inscripcion/retomar";
import { DEFINICIONES } from "@/modules/inscripcion/config/paises";
import { borrarRetorno, CLAVE_RETORNO, leerRetorno, marcarRetorno } from "@/shared/navegacion/retorno";

function almacen(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

const DIA = 864e5;
const ahora = Date.UTC(2026, 11, 11, 15);
const datos = {
  ciudad: "montevideo", nombres: "Ana", apellidos: "Prueba", correo: "ana.prueba@gmail.com", direccion: "Calle Falsa 123",
  genero: "mujer", poblaciones: ["ninguna"], poblacionOtra: "x", ingresos: "menos_1", talla: "M",
} as never;

describe("avance en el dispositivo", () => {
  it("guarda respuestas, paso e identificador por país, sin género, poblaciones ni ingresos", () => {
    const local = almacen();
    const id = nuevoIdBorrador();
    guardarAvance("uy", { id, datos, paso: "estudios" }, ahora, local);
    const crudo = JSON.parse(local.m.get("convocatoria:avance:uy")!);
    for (const c of CAMPOS_SENSIBLES) expect(crudo.datos).not.toHaveProperty(c);
    expect(crudo).toMatchObject({ id, paso: "estudios", guardado: ahora, vence: ahora + 7 * DIA });
    expect(crudo.datos).toMatchObject({ nombres: "Ana", direccion: "Calle Falsa 123", talla: "M" });
    const leido = leerAvance("uy", ahora + DIA, local, almacen())!;
    expect(leido).toMatchObject({ id, paso: "estudios" });
    expect(leido.datos).not.toHaveProperty("genero");
    // Otro país no lo ve.
    expect(leerAvance("col", ahora, local, almacen())).toBeNull();
  });

  it("vence a los 7 días del último guardado y entonces se borra", () => {
    const local = almacen();
    const sesion = almacen();
    const id = nuevoIdBorrador();
    guardarAvance("uy", { id, datos, paso: "personales" }, ahora, local);
    marcarEnUso("uy", id, sesion);
    expect(leerAvance("uy", ahora + 7 * DIA - 1, local, sesion)).not.toBeNull();
    // Guardar de nuevo renueva el plazo.
    guardarAvance("uy", { id, datos, paso: "estudios" }, ahora + 6 * DIA, local);
    expect(leerAvance("uy", ahora + 12 * DIA, local, sesion)).not.toBeNull();
    expect(leerAvance("uy", ahora + 13 * DIA, local, sesion)).toBeNull();
    expect(local.m.has("convocatoria:avance:uy")).toBe(false);
    expect(enUsoEnEstaPestana("uy", id, sesion)).toBe(false);
  });

  it("al enviar con éxito (o con «Empezar de nuevo») se borra todo el avance local", () => {
    const local = almacen();
    const sesion = almacen();
    const id = nuevoIdBorrador();
    guardarAvance("uy", { id, datos, paso: "autorizacion" }, ahora, local);
    marcarEnUso("uy", id, sesion);
    expect(enUsoEnEstaPestana("uy", id, sesion)).toBe(true);
    borrarAvance("uy", local, sesion);
    expect(local.m.size).toBe(0);
    expect(sesion.m.size).toBe(0);
    expect(leerAvance("uy", ahora, local, sesion)).toBeNull();
  });

  it("un avance manipulado o roto se descarta sin romper el formulario", () => {
    for (const crudo of ["{roto", JSON.stringify({ id: "no-uuid", datos: {}, guardado: ahora, vence: ahora + DIA }), JSON.stringify({ id: nuevoIdBorrador(), datos: { correo: 5 }, guardado: ahora, vence: ahora + DIA })]) {
      expect(leerAvance("uy", ahora, almacen({ "convocatoria:avance:uy": crudo }), almacen())).toBeNull();
    }
  });

  it("el avance del formato anterior (sessionStorage) se migra una vez, en uso en esa pestaña", () => {
    const local = almacen();
    const sesion = almacen({ "convocatoria:inscripcion:uy": JSON.stringify({ datos: { nombres: "Ana", genero: "mujer" }, paso: "personales" }) });
    const a = leerAvance("uy", ahora, local, sesion)!;
    expect(a).toMatchObject({ paso: "personales", datos: { nombres: "Ana" } });
    expect(a.datos).not.toHaveProperty("genero");
    expect(sesion.m.has("convocatoria:inscripcion:uy")).toBe(false);
    expect(enUsoEnEstaPestana("uy", a.id, sesion)).toBe(true);
  });
});

describe("paso al que lleva retomar", () => {
  const def = DEFINICIONES.uy;
  const hoy = "2026-12-11";
  it("va al último paso guardado si los anteriores están completos", () => {
    expect(pasoParaRetomar(def, {} as never, "ubicacion", hoy)).toBe("ubicacion");
    expect(pasoParaRetomar(def, {} as never, undefined, hoy)).toBe(def.pasos[0]!.id);
  });
  it("si falta algo antes (p. ej. lo sociodemográfico, que no se guarda), va al primer paso incompleto", () => {
    // Sin ningún dato, retomar en «autorizacion» lleva al primer paso.
    expect(pasoParaRetomar(def, {} as never, "autorizacion", hoy)).toBe(def.pasos[0]!.id);
  });
});

describe("retorno desde /privacidad", () => {
  it("anota la ruta del formulario y devuelve la dirección para continuar; vence a los 7 días", () => {
    const a = almacen();
    marcarRetorno("/inscripcion/uruguay", a, ahora);
    expect(leerRetorno(a, ahora + DIA)).toBe("/inscripcion/uruguay?continuar=1");
    expect(leerRetorno(a, ahora + 8 * DIA)).toBeNull();
    borrarRetorno(a);
    expect(leerRetorno(a, ahora)).toBeNull();
  });
  it("solo acepta rutas de formulario (nada de otros sitios ni rutas inventadas)", () => {
    const a = almacen();
    marcarRetorno("https://otro.sitio/x", a, ahora);
    expect(a.m.size).toBe(0);
    a.setItem(CLAVE_RETORNO, JSON.stringify({ ruta: "//evil.com/inscripcion/uy", t: ahora }));
    expect(leerRetorno(a, ahora)).toBeNull();
    a.setItem(CLAVE_RETORNO, JSON.stringify({ ruta: "/admin", t: ahora }));
    expect(leerRetorno(a, ahora)).toBeNull();
  });
});
