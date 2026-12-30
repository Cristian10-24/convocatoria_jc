# Panel de administración · diseño

Rama `feature/rediseno-panel`. Solo cambia lo que se ve en `/admin` después de entrar: ni las páginas públicas, ni el
formulario, ni las rutas de la API, ni los permisos por rol.

- **Menú lateral** (`src/shared/ui/MarcoPanel.tsx`, `NavPanel.tsx`): Inicio; Inscritos (Todos, Incompletas, Posibles duplicados, Embudo) y
  Usuarios, según los permisos. Se contrae en escritorio y en el celular se abre con el botón de la derecha.
- **Estilos aislados**: todo va bajo `.ad.marco`, que solo existe en el marco del panel. El acceso (`.ad.acceso`) y lo
  público (`.jc`) no lo usan.
- **Modo claro y oscuro**: sigue el del dispositivo hasta que la persona lo cambia en el menú. El oscuro es negro con
  grises neutros.
- **Dos cookies de preferencia**, solo en `/admin` y sin datos personales: `jc_panel_tema` (`claro` u `oscuro`) y
  `jc_panel_menu` (`contraido` o `abierto`). El servidor las lee para pintar bien desde la primera carga.
- **Filtros**: un solo botón abre el panel lateral; lo aplicado queda como etiquetas que se quitan una a una. Siguen
  viviendo en la dirección, así que los enlaces guardados funcionan igual. Los campos salen de
  `src/modules/inscripcion/components/panel/camposFiltro.ts`.
- **Usuarios**: lista simple con «Editar»; crear, cambiar, restablecer contraseña y desactivar pasan en un panel lateral.
- **Convocatoria › Países y fechas** (`src/modules/paises`, solo Administración): abrir, pausar, cerrar o programar cada país,
  con vista previa, confirmación e historial. Cerrar pide escribir el nombre del país. Reglas en DECISIONES 59 a 64.
- **Convocatoria › Ciudades** (`src/modules/inscripcion/ciudades`, solo Administración): las sedes de cada país y sus ciudades cercanas.
  `modelo.ts` tiene las reglas (puras) y `almacen.ts` guarda. Reglas en DECISIONES 121 a 124.
- **Convocatoria › Fases** (`src/modules/fases`, reglas en `shared/config/fases.ts`, solo Administración): fechas, orden, tipo y
  requisito de cada fase, y ampliar el cierre de una que ya empezó. Reglas en DECISIONES 86 a 88.
- **Convocatoria › Formulario** (`src/modules/inscripcion/formulario`, solo Administración): preguntas por paso, borrador, vista previa y
  publicación. `modelo.ts` tiene las reglas (puras), `base.ts` reúne los cuatro países para el panel, `aplicar.ts` arma la definición de un
  país y `almacen.ts` guarda. Reglas en DECISIONES 89 a 94.
- **Selección › Fase 2** (`src/modules/seleccion/fase2`): Accesos, Seguimiento y Preguntas llevan cada uno su ida y vuelta de
  archivos; Simulación y Resultado deciden quién pasa a entrevista. La página de la persona es `/fase-2`. Reglas en DECISIONES 95 a 104.
- **Inscritos › Posibles duplicados** (`panel/revision.ts`, `panel/decisiones.ts`): grupos de inscripciones que comparten datos, comparación y
  decisión. Todos los roles consultan; solo Administración decide. Reglas en DECISIONES 71 a 74.
- **Piezas comunes** en `src/shared/ui/panel/`: `Cajon` (panel lateral), `Confirmacion`, `BarraFiltros`, `FiltrosUrl`,
  `MenuExportar` y `MenuAcciones` (tres puntos).
- **Iconos**: `lucide-react` (licencia ISC), solo donde ayudan a entender la acción.

## Correos (rama `feature/correos`)

Solo Administración (`gestionar_correos`); para los demás la sección no existe.

| Pantalla | Qué hace |
|---|---|
| `/admin/correos` | Envíos de cada fase que ya empezó: cuántos son, cuántos salieron, cuántos no y cómo van. |
| `/admin/correos/plantillas` | El texto de cada correo, con vista previa en computador y celular. |
| `/admin/correos/preparar?envio=f1-no` | Cuatro pasos: destinatarios, mensaje, prueba y confirmar. |
| `/admin/correos/envio/f1-no` | Avance por tandas, pausa, y los que no salieron, para corregirlos o intentarlo otra vez. |

Los datos `{nombre}`, `{ciudad}`, `{fecha límite}` y los demás se llenan solos; las fechas salen de «Fases». El código está en
`src/modules/correos` (reglas, registro y pantallas), `src/shared/correos` (textos y armado) y `src/app/_datos/correos.ts` (de dónde sale
cada lista). Reglas en `DECISIONES.md`, 112 a 120. Con el correo sin configurar, las pantallas funcionan y avisan que no se puede enviar.

## Inicio, Estadísticas y ficha (rama `feature/inicio-ficha`)

- **Inicio** (`/admin`): `src/app/_datos/inicio.ts` reúne los datos y `src/modules/inicio/armar.ts` decide, sin base de datos, qué fase se
  muestra, qué tareas y qué columnas lleva «Avance por ciudad».
- **Estadísticas** (`/admin/estadisticas`): el tablero de siempre, con sus filtros en la dirección.
- **Ficha** (`/admin/inscritos/<id>?ver=&de=`): `ver` es la pestaña (`fase2`, `entrevista`, `contrato`, `correos`, `comentarios`; sin nada,
  Datos) y `de` decide a dónde vuelve (`f1`, `f2`). `src/app/_datos/ficha.tsx` une los módulos `ficha`, `inscripcion` y `seleccion`.
- Permisos nuevos: `editar_inscritos` (Administración) y `comentar` (Administración, Dirección, Coordinación y Consulta). Filtro nuevo en Inscritos: `correo=fallido`.

## Segundo paso y «Mi cuenta» (rama `feature/segundo-paso`)

- **`/admin/cuenta`** (todos los roles): datos de la persona, activar o quitar el segundo paso y crear códigos de recuperación.
- **`/admin/segundo-paso`** lo activa y **`/admin/codigo`** lo pide al entrar. **Usuarios** muestra quién lo tiene, permite pedirlo a todos y
  quitárselo a quien perdió el celular. Código en `src/modules/auth/segundo`. Reglas en `DECISIONES.md`, 128 a 131.

## Entrevistas y selección final

| Pantalla | Qué hace |
|---|---|
| `/admin/seleccion/entrevistas` · `/<n>` · `/<n>/hojas` | Jornadas, paneles, puestos, avance y hojas para imprimir. Las organizan Administración, Dirección y Coordinación; Consulta solo mira. |
| `/admin/jurado` · `/<n>` · `/<n>/hoja` | Lo único que ve un jurado: sus jornadas, su tabla y su hoja. |
| `/admin/seleccion/final` | Fórmula general y de cada ciudad, cupos y mínimos, y resultado. Cada ciudad se confirma aparte. |
| `/admin/seleccion/contratos?ciudad=&tab=` | En qué va cada contrato, seguimiento y WhatsApp, lista de espera, plantillas y documentos sin reconocer. |

Las tres preguntas de la entrevista ya vienen escritas y se cambian en «Configuración» hasta que se ponga la primera nota. Código en
`src/modules/entrevistas`, `src/modules/final` y `src/modules/contratos`. Reglas en `DECISIONES.md`, 135 a 149 y 161 a 168.
Para conectar ZapSign: `docs/operacion/zapsign.md`.
