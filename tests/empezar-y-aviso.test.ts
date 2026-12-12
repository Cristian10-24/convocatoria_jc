// «Empezar de nuevo» con confirmación propia (no la del navegador) y aviso único de datos guardados solo en el paso de
// Datos personales. Sin DOM en las pruebas: el diálogo se revisa renderizado en el servidor y el formulario por su código.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IU } from "@/modules/inscripcion/config/interfaz";
import { DEFINICIONES } from "@/modules/inscripcion/config/paises";
import { listaPasos, muestraAvisoDatos, PASO_AVISO_DATOS } from "@/modules/inscripcion/retomar";
import DialogoConfirmar from "@/shared/ui/DialogoConfirmar";

const FORMULARIO = readFileSync("src/modules/inscripcion/components/Formulario.tsx", "utf8");

describe("confirmación de «Empezar de nuevo»", () => {
  const html = renderToStaticMarkup(
    createElement(DialogoConfirmar, { abierto: false, textos: IU.avance.confirmar, alConfirmar: () => {}, alCerrar: () => {} }),
  );

  it("es un <dialog> nativo con título, texto y los botones del diseño", () => {
    expect(html).toMatch(/^<dialog class="dc"/);
    expect(html).toContain("¿Empezar de nuevo?");
    expect(html).toContain("Se borrará lo que llenaste en este dispositivo.");
    // Título y texto enlazados al diálogo para el lector de pantalla; sin role="dialog" ni aria-modal (los da showModal).
    const t = /aria-labelledby="([^"]+)"/.exec(html)![1];
    const d = /aria-describedby="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`<h1 id="${t}"`);
    expect(html).toContain(`<p id="${d}"`);
    expect(html).not.toMatch(/role="dialog"|aria-modal/);
  });

  it("«Sí, empezar de nuevo» con borde y «Cancelar» como principal, en ese orden", () => {
    const botones = [...html.matchAll(/<button[^>]*class="dc-btn ([^"]+)"[^>]*>([^<]+)<\/button>/g)].map((m) => [m[1], m[2]]);
    expect(botones).toEqual([["dc-ter", "Sí, empezar de nuevo"], ["dc-pri", "Cancelar"]]);
  });

  it("al abrirse, el foco va a «Cancelar» (después de showModal, que enfocaría el primer botón)", () => {
    const src = readFileSync("src/shared/ui/DialogoConfirmar.tsx", "utf8");
    expect(src).toMatch(/d\.showModal\(\);[\s\S]{0,300}cancelar\.current\?\.focus\(\)/);
    expect(src).toMatch(/data-accion="cancelar" ref=\{cancelar\}/);
  });

  it("el formulario ya no usa la confirmación del navegador ni el enlace en los pasos", () => {
    expect(FORMULARIO).not.toMatch(/window\.confirm|confirm\(/);
    expect(FORMULARIO).not.toContain("f-nuevo");
    // El único botón «Empezar de nuevo» está en la tarjeta y solo abre el diálogo.
    expect(FORMULARIO.match(/\{IU\.avance\.empezar\}/g)).toHaveLength(1);
    expect(FORMULARIO).toMatch(/id="empezar_de_nuevo"[^>]*onClick=\{\(\) => setConfirmando\(true\)\}/);
  });

  it("el avance local solo se borra al confirmar (o al enviar la inscripción)", () => {
    expect(FORMULARIO).toMatch(/<DialogoConfirmar[^>]*alConfirmar=\{empezarDeNuevo\}[^>]*alCerrar=\{\(\) => setConfirmando\(false\)\}/);
    expect(FORMULARIO.match(/borrarAvance\(pais\)/g)).toHaveLength(2);
    const llamadas = FORMULARIO.match(/empezarDeNuevo\b(?!\s*=)/g) ?? [];
    expect(llamadas).toEqual(["empezarDeNuevo"]); // solo como alConfirmar
  });
});

describe("aviso de datos guardados", () => {
  it("se muestra solo en el paso de Datos personales, en todos los países", () => {
    for (const def of Object.values(DEFINICIONES)) {
      const ids = listaPasos(def, {} as never, "2026-12-11").map((p) => p.id);
      expect(ids).toContain(PASO_AVISO_DATOS);
      expect(ids.filter(muestraAvisoDatos)).toEqual(["personales"]);
    }
    expect(FORMULARIO.match(/IU\.avisoBorrador\b/g)).toHaveLength(1);
    expect(FORMULARIO).toMatch(/muestraAvisoDatos\(paso\.id\) \? \(\s*<p className="f-borrador">/);
  });

  it("une los dos avisos, en voseo para Uruguay y tuteo para los demás", () => {
    expect(IU.avisoBorrador.vos).toBe(
      "Guardamos tus datos de contacto para que puedas retomar tu inscripción y recordártela si no la terminás. Tu avance también queda en este dispositivo por 7 días.",
    );
    expect(IU.avisoBorrador.tu).toContain("si no la terminas. Tu avance también queda en este dispositivo por 7 días.");
    expect(IU.avisoBorradorEnlace).toBe("Cómo usamos tus datos");
  });
});
