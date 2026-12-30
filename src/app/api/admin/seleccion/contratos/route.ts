// POST { accion, … }: leer los estados en ZapSign, plantillas, cupos que pasan, documentos sin reconocer y aviso de WhatsApp.
// «actualizar» se repite con el mismo `desde` hasta que no quede nada por leer.
import { NextResponse } from "next/server";
import { constanciaContratos, falloContratos, fuenteContratos, gestorContratos } from "@/app/_datos/contratos";
import { alcanceDe } from "@/modules/auth/permisos";
import { Accion } from "@/modules/contratos/acciones";
import { actualizar, cambiar, permitido, verSiguiente } from "@/modules/contratos/service";
import { errorJson, leerCuerpo } from "@/shared/http/peticion";

export const maxDuration = 60;
const NO_GUARDAR = { headers: { "Cache-Control": "no-store" } };

export async function POST(req: Request): Promise<NextResponse> {
  const g = await gestorContratos(req);
  if ("error" in g) return g.error;
  const cuerpo = await leerCuerpo(req, Accion);
  if ("error" in cuerpo) return cuerpo.error;
  const a = cuerpo.datos, u = g.usuario, alcance = alcanceDe(u);
  // Un intento sin permiso queda registrado.
  if (!permitido(g.permisos, a.accion)) {
    await constanciaContratos(req, u, "contratos_denegado", a.accion);
    return errorJson(403, "sin_permiso", { mensaje: "Tu usuario no tiene permiso para hacer esto." });
  }
  if (a.accion === "actualizar") { const r = await actualizar(fuenteContratos, a.desde); return r.ok ? NextResponse.json(r, NO_GUARDAR) : falloContratos(r); }
  if (a.accion === "siguiente") { const r = await verSiguiente(fuenteContratos, alcance, g.permisos, a.lugar, a.id); return r.ok ? NextResponse.json(r, NO_GUARDAR) : falloContratos(r); }
  const r = await cambiar(fuenteContratos, alcance, g.permisos, u, a);
  if (!r.ok) return falloContratos(r);
  await constanciaContratos(req, u, a.accion === "plantilla" || a.accion === "quitarPlantilla" ? "contratos_plantilla" : a.accion === "unir" ? "contratos_unido" : a.accion === "whatsapp" ? "contratos_whatsapp" : "contratos_cupo", r.cambio);
  return NextResponse.json({ ok: true, aviso: r.aviso }, NO_GUARDAR);
}
