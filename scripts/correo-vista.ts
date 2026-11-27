// Vista previa local de los correos (sin enviar nada). Uso: npm run correo:vista
// Escribe los HTML y el texto plano en .vista-correo/ (no se versiona) con datos FALSOS: ábrelos en el navegador.
// Sin await en el nivel superior: tsx compila a CommonJS. Todo va dentro de main().
// El logo se carga de APP_URL (por defecto el sitio publicado); con `APP_URL=http://localhost:3000` se usa el local.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { correoRestablecer } from "@/modules/auth/config/correo";
import { correoConfirmacion, type DatosConfirmacion } from "@/modules/inscripcion/config/correo";

function main(): void {
  const salida = join(process.cwd(), ".vista-correo");
  mkdirSync(salida, { recursive: true });

  const base = { para: "prueba@ejemplo.org", anio: "2027", nombre: "María José" } as const;
  const casos: [string, DatosConfirmacion][] = [
    ["uy-persona", { ...base, destinatario: "persona", trato: "vos", etapa: "preinscripciones", paisSlug: "uy", pais: "Uruguay", radicado: "JC27-UY-7K3Q9M2A" }],
    ["uy-adulto", { ...base, destinatario: "adulto", trato: "vos", etapa: "preinscripciones", paisSlug: "uy", pais: "Uruguay", radicado: "JC27-UY-7K3Q9M2A", adulto: "Laura" }],
    ["col-persona", { ...base, destinatario: "persona", trato: "tu", etapa: "inscripciones", paisSlug: "col", pais: "Colombia", radicado: "JC27-COL-4F8B2X1Z" }],
    ["col-adulto", { ...base, destinatario: "adulto", trato: "tu", etapa: "inscripciones", paisSlug: "col", pais: "Colombia", radicado: "JC27-COL-4F8B2X1Z", adulto: "Laura" }],
  ];

  const indice: string[] = [];
  for (const [nombre, datos] of casos) {
    const c = correoConfirmacion(datos);
    writeFileSync(join(salida, `${nombre}.html`), c.html, "utf8");
    writeFileSync(join(salida, `${nombre}.txt`), `Asunto: ${c.asunto}\n\n${c.texto}\n`, "utf8");
    indice.push(`<li><a href="${nombre}.html">${nombre}</a> · <a href="${nombre}.txt">texto plano</a> — ${c.asunto}</li>`);
  }
  const r = correoRestablecer({ correo: "prueba@ejemplo.org", nombre: "Persona Prueba", enlace: "https://convocatoria.tocaunavida.org/admin/restablecer#t=ejemplo", minutos: 30 });
  writeFileSync(join(salida, "restablecer.html"), r.html, "utf8");
  indice.push(`<li><a href="restablecer.html">restablecer</a> — ${r.asunto}</li>`);

  writeFileSync(join(salida, "index.html"), `<!doctype html><meta charset="utf-8"><title>Correos</title><ul>${indice.join("")}</ul>`, "utf8");
  console.log(`Vista previa en ${join(salida, "index.html")}`);
}

try {
  main();
} catch (e) {
  console.error("No se pudo generar la vista previa:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
