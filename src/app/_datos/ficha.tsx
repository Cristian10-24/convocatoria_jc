// Reúne la ficha de una persona (un módulo no importa de otro: se unen aquí, en `app`). `doc` ya pasó por el alcance de quien mira.
import "server-only";
import { aLocal, fechaHora } from "@/shared/config/calendario";
import { rango, type TipoFase } from "@/shared/config/fases";
import { NOMBRE_PAIS } from "@/shared/config/paises";
import { nombreClave, partes } from "@/shared/correos/plantillas";
import { leerFases } from "@/shared/convocatoria/fases";
import { alcanceDe, puede } from "@/modules/auth/permisos";
import type { UsuarioSesion } from "@/modules/auth/service";
import { NOMBRE_ESTADO } from "@/modules/contratos/config";
import { tramiteDe } from "@/modules/contratos/service";
import { MOTIVO, motivoDe } from "@/modules/correos/reglas";
import { mensajesDe } from "@/modules/correos/repository";
import FichaEntrevista from "@/modules/entrevistas/components/FichaEntrevista";
import { entrevistasDe } from "@/modules/entrevistas/ficha";
import { confirmadoDe } from "@/modules/final/service";
import { chipDe } from "@/modules/ficha/textos";
import type { Chip, DatosFicha, FilaCorreo } from "@/modules/ficha/tipos";
import DatosInscrito from "@/modules/inscripcion/components/panel/DatosInscrito";
import EditarDatos from "@/modules/inscripcion/components/panel/EditarDatos";
import { TIPOS_CORREO, type EstadoCorreo, type TipoCorreo } from "@/modules/inscripcion/correo/repository";
import { correosDeInscripcion } from "@/modules/inscripcion/correo/service";
import { leerFormularios } from "@/modules/inscripcion/formulario/leer";
import { opcionesDe } from "@/modules/inscripcion/mostrar";
import { repetidasEntre } from "@/modules/inscripcion/panel/decisiones";
import { editablesDe } from "@/modules/inscripcion/panel/editar";
import { armarLugares } from "@/modules/inscripcion/panel/paraSeleccion";
import { nombreCiudad, nombreCompleto, valorCampo } from "@/modules/inscripcion/panel/presentacion";
import type { Inscripcion } from "@/modules/inscripcion/repository";
import FichaFase2 from "@/modules/seleccion/components/FichaFase2";
import { recorridoDe, type ResultadoFinal } from "@/modules/seleccion/recorrido";
import { fuenteContratos } from "./contratos";
import { inscripciones, personas } from "./personas";

const ESTADO: Record<EstadoCorreo, Chip> = {
  enviado: { texto: "Enviado", clase: "chip c-si" }, pendiente: { texto: "En espera", clase: "chip c-alerta" }, enviando: { texto: "Enviando", clase: "chip c-info" }, fallido: { texto: "No salió", clase: "chip c-mal" },
};
const NOMBRE_CORREO: Record<TipoCorreo, string> = { confirmacion: "Confirmación de la inscripción", confirmacion_adulto: "Confirmación para el acudiente" };

/** Su dirección sale del contrato, no de la inscripción. */
const clave5 = (clave: string): boolean => clave === "f5-acu";
/** El correo que tenía la persona en ese momento: pudo corregirse después. */
export function correoEn(doc: Pick<Inscripcion, "correo" | "cambios">, en: number): string {
  return doc.cambios?.find((c) => c.campo === "correo" && c.en.getTime() > en)?.antes ?? doc.correo;
}

/** Lo que decidió la selección final y lo que pasó después con su cupo. */
async function resultadoDe(id: string, pais: Inscripcion["pais"]): Promise<ResultadoFinal | null> {
  const r = await confirmadoDe(id), t = r && r.grupo !== "bajo" ? await tramiteDe(fuenteContratos, id, pais) : null;
  if (!r || !t) return r;
  const fecha = t.en ? { fecha: fechaHora(aLocal(t.en, "col")) } : {}, quien = t.quien ? { quien: t.quien } : {};
  const paso = t.cupo === "paso" ? { estado: "no" as const, resultado: "Pasó el cupo", motivo: t.detalle, ...fecha, ...quien } : t.cupo !== "con" ? undefined
    : t.estado === "fir" ? { estado: "ok" as const, resultado: "Contrato firmado", ...fecha } : { estado: t.estado === "rec" || t.estado === "ven" ? ("espera" as const) : ("curso" as const), resultado: NOMBRE_ESTADO[t.estado].nombre, motivo: t.detalle };
  return { ...r, despues: { cupo: t.cupo === "paso" ? "perdido" : t.cupo, deLista: t.deLista, ...(t.detalle ? { motivo: t.detalle } : {}), ...(t.quien ? { por: t.quien } : {}), ...(t.en ? { en: t.en } : {}), ...(paso ? { paso } : {}) } };
}

export async function datosFicha(u: UsuarioSesion, doc: Inscripcion): Promise<DatosFicha> {
  const alcance = alcanceDe(u), id = doc._id!.toHexString(), edita = puede(u.rol, "editar_inscritos");
  const [formularios, { fases }, registros, repetidas, mensajes, final] = await Promise.all([leerFormularios(), leerFases(), correosDeInscripcion(doc._id!), repetidasEntre([id]), mensajesDe(id), resultadoDe(id, doc.pais)]);
  const lugares = armarLugares(formularios), lugar = lugares.de(doc.pais, doc.sede);
  const r = await recorridoDe({ inscripciones, personas }, alcance, { id, pais: doc.pais, lugar }, fases, final);
  const cuando = (en: Date | number) => fechaHora(aLocal(typeof en === "number" ? en : en.getTime(), doc.pais));
  const def = formularios.de(doc), ciudad = lugares.nombre(lugar) ?? nombreCiudad(doc);

  // Si el acudiente usa el mismo buzón que la persona, le basta un solo correo.
  const adulto = doc.acudiente?.correo, direccion: Record<TipoCorreo, string | null> = { confirmacion: doc.correo, confirmacion_adulto: adulto && adulto.toLowerCase() !== doc.correo.toLowerCase() ? adulto : null };
  const reenvia = puede(u.rol, "reenviar_correos");
  const correos = TIPOS_CORREO.flatMap((tipo): FilaCorreo[] => {
    const c = registros.find((x) => x.tipo === tipo), a = direccion[tipo];
    if (!c && !a) return [];
    return [{
      id: tipo, nombre: NOMBRE_CORREO[tipo], para: c?.destinatario ?? a!, estado: c ? ESTADO[c.estado] : { texto: "Sin registro", clase: "chip c-no" }, fecha: c ? cuando(c.enviadoEn && c.estado === "enviado" ? c.enviadoEn : c.actualizadoEn) : "—",
      ...(c?.estado === "fallido" && c.ultimoError ? { motivo: c.ultimoError } : {}), ...(reenvia && a ? { reenviar: { url: `/api/admin/inscritos/${id}/correo`, cuerpo: { tipo }, a } } : {}),
    }];
  });
  const acceso = r.fase2?.correoAcceso;
  if (acceso) correos.push({
    id: "acceso", nombre: "Acceso a la prueba de la fase 2", para: correoEn(doc, acceso.en), estado: ESTADO[acceso.estado], fecha: cuando(acceso.en),
    ...(puede(u.rol, "gestionar_accesos") ? { reenviar: { url: `/api/admin/seleccion/accesos/${id}/correo`, cuerpo: {}, a: doc.correo } } : {}),
  });

  // Los correos de cada fase. El registro no guarda la dirección: se muestra la que tenía en ese momento.
  for (const m of mensajes) {
    const { fase, grupo } = partes(m.clave), f = fases.find((x) => x.id === fase);
    correos.push({
      id: m.clave, nombre: f ? nombreClave(f, grupo) : "Una fase que ya no está", para: clave5(m.clave) ? "El acudiente que aparece en su contrato" : grupo === "acu" ? (doc.cambios?.find((c) => c.campo === "acudienteCorreo" && c.en.getTime() > m.en)?.antes ?? adulto ?? "Acudiente") : correoEn(doc, m.en),
      estado: ESTADO[m.estado], fecha: cuando(m.en), ...(m.estado === "fallido" ? { motivo: MOTIVO[motivoDe(m.error)] } : {}),
    });
  }

  const plazo = (tipo: TipoFase, que: string) => {
    const f = fases.find((x) => x.activa && x.tipo === tipo && x.inicio && x.fin);
    return f ? `${que} van del ${rango(f).replace(" – ", " al ")}.` : "";
  };
  const a = doc.acudiente, entrevistas = await entrevistasDe(id, doc.pais, fases.find((f) => f.activa && f.tipo === "entrevista"));
  return {
    id, nombre: nombreCompleto(doc), radicado: doc.radicado, lugar: `${ciudad}, ${NOMBRE_PAIS[doc.pais]}`, edad: `${doc.edad} años al inscribirse`, menor: Boolean(a),
    chip: chipDe(r.actual, r.fuera), repetida: repetidas.has(id), fuera: r.fuera, alertas: doc.alertas.map((x) => x.motivo),
    pasos: [{ id: "inscripcion", nombre: "Inscripción", estado: "ok", resultado: "Enviada", fecha: cuando(doc.creadoEn), quien: "la propia persona" }, ...r.pasos],
    acudiente: a ? [{ nombre: "Nombre", valor: `${a.nombres} ${a.apellidos}` }, { nombre: "Relación", valor: valorCampo(doc, "acudienteRelacion", undefined, formularios) }, { nombre: "WhatsApp", valor: a.telefono }, { nombre: "Correo", valor: a.correo }] : null,
    correos, entrevistas: plazo("entrevista", "Las entrevistas"), contratos: plazo("contrato", "Los contratos"),
    datos: <DatosInscrito doc={doc} verSensibles={alcance.verSensibles} verCambios={edita} formularios={formularios} />,
    fase2: r.fase2 ? <FichaFase2 fase2={r.fase2} ciudad={ciudad} /> : null,
    entrevista: entrevistas.length ? <FichaEntrevista entrevistas={entrevistas} /> : null,
    editar: edita ? <EditarDatos id={id} radicado={doc.radicado} edicion={doc.edicion ?? 0} datos={editablesDe(doc)} conAcudiente={Boolean(a)} relaciones={opcionesDe(def, "acudienteRelacion") ?? []} /> : null,
    comenta: puede(u.rol, "comentar"),
  };
}
