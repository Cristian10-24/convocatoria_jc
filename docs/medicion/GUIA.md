# Guía: GTM, GA4 y Meta Pixel para la convocatoria

IDs: GTM **GTM-M3WG2Q97** · GA4 **G-WLP1YGG8Z5** · Meta Pixel **1363693481295330**.
Plan de eventos: `docs/medicion/PLAN.md`. Contenedor: `docs/medicion/gtm-convocatoria-jc.json`.

## 1. Variables de entorno en Vercel

| Variable | Valor | Entornos |
|---|---|---|
| `NEXT_PUBLIC_GTM_ID` | `GTM-M3WG2Q97` | **Preview** primero. Production solo cuando se apruebe el paso a producción. |
| `META_CAPI_TOKEN` | token de la API de conversiones (sección 5 b) | Production y Preview. Marcar **Sensitive**. |
| `META_TEST_EVENT_CODE` | código de «Probar eventos» (ej. `TEST12345`) | Solo **Preview** y solo mientras se prueba. |
| `META_PIXEL_ID` | no hace falta (por defecto 1363693481295330) | Solo si se cambia de pixel. |

- GA4 y el Pixel viven dentro del contenedor; en Vercel solo van el ID de GTM y las variables de la API de conversiones.
- Se lee en el build: después de crearla o cambiarla hay que volver a desplegar (Redeploy).
- Sin ella no se carga nada (ni GTM ni el banner). Sirve como interruptor de emergencia: borrarla y redesplegar.
- Agregarla también a `.env.example` (sin valor) para documentarla.

## 2. Importar el contenedor en GTM

1. tagmanager.google.com → contenedor **GTM-M3WG2Q97** → **Administrar** → **Importar contenedor**.
2. Archivo: `gtm-convocatoria-jc.json`. Espacio de trabajo: **Nuevo** (nombre: «Importación plan de medición»).
3. Opción de importación: **Combinar** → **Renombrar** etiquetas, activadores y variables en conflicto (si el contenedor
   está vacío, da igual). Confirmar.
4. Revisar que quedaron:
   - **Etiquetas (9)**: GA4 - Etiqueta de Google · GA4 - page_view · GA4 - eventos del sitio · GA4 - clic_boton ·
     Meta - PageView · Meta - ViewContent · Meta - InitiateCheckout · Meta - Lead · Meta - CompleteRegistration.
   - **Activadores (10)**: CE - pagina_vista · CE - consentimiento analitica · CE - consentimiento publicidad ·
     CE - eventos del sitio (GA4) · CE - view_content · CE - inscripcion_abierta · CE - inscripcion_enviada ·
     CE - inscripcion_exitosa · **Clic - botones con id** (tipo «Todos los elementos», solo `button[id]`) ·
     **Clic - solo enlaces con id** (tipo «Solo enlaces», solo `a[id]`).
   - **Variables**: 21 «DLV - …» (capa de datos, incluidas `sede`, `event_id`, `analitica` y `publicidad`),
     **JS - id del boton** (id del botón o enlace más cercano a lo que se tocó) y las integradas **Event**,
     **Click Element**, **Click ID**, **Click Text** y **Click URL** activadas.
   - **Versión anterior ya publicada (v3)**: importar este archivo con **Sobrescribir** en un espacio de trabajo nuevo.
     Cambia: el activador «CE - consentimiento aceptado» se reemplaza por los dos de categoría (borrar el viejo si
     queda), Meta pasa a exigir solo `ad_storage`, se agregan los clics por id, `paso_anterior` e
     `inscripcion_retomada` entran a GA4, y las variables nuevas.
5. En cada etiqueta → **Configuración avanzada → Configuración de consentimiento**: debe decir «Requerir consentimiento
   adicional»: **GA4 con `analytics_storage`** (categoría Analítica del banner) y **Meta con `ad_storage`** (categoría
   Publicidad). Consent Mode en modo básico: sin la categoría elegida, la etiqueta no se activa.
6. Si la importación falla o falta algo, crearlo a mano con la misma lista (la sección 7 tiene el detalle).

## 3. Probar con Vista previa de GTM (antes de publicar)

1. En GTM → **Vista previa** → URL del **preview de Vercel** de la rama `feature/seguimiento` (ej. `/uruguay`).
2. En la página: aparece el aviso «Tu privacidad es importante» con «Aceptar todas», «Solo necesarias» y el enlace
   «Configurar preferencias». **Sin elegir**: en
   Tag Assistant las etiquetas figuran como *bloqueadas por consentimiento* y la pestaña **Consentimiento** muestra
   todo en `Denied`.
3. **Configurar preferencias** → activar solo **Analítica** → «Guardar preferencias»: `analytics_storage` pasa a `Granted`,
   `ad_storage` sigue `Denied`; se dispara *GA4 - page_view* y **no** *Meta - PageView*. Luego, desde «Preferencias de
   cookies» (pie), activar también Publicidad: se dispara *Meta - PageView*.
4. Tocar un botón con id (p. ej. «Siguiente» → `siguiente_ubicacion`, «Inscribirme» del inicio → `inscribirme_hero`):
   se dispara *GA4 - clic_boton* con `boton_id`.
5. Recorrer: clic en «Inscribirme» (`cta_inscribirme` con `ubicacion`) → formulario (`inscripcion_abierta`,
   `paso_visto`) → «Siguiente» con un campo vacío (`error_validacion` con `campo`) → completar pasos
   (`paso_completado`) → enviar (`inscripcion_enviada`, `inscripcion_exitosa`).
   Para probar el envío usar datos falsos y borrar después esa inscripción del panel (o usar un entorno de pruebas).
6. En cada evento, la pestaña **Capa de datos** no debe mostrar nombre, correo, teléfono ni documento.
7. Probar **Solo necesarias** en una ventana privada: ninguna etiqueta debe activarse y no debe quedar ninguna cookie
   de Google ni de Meta (DevTools → Application → Cookies).
8. Quitar un permiso desde «Preferencias de cookies»: el sitio borra `_ga`/`_ga_<id>` (Analítica) o `_fbp`/`_fbc`
   (Publicidad) de nuestro dominio, corta GA4 (`ga-disable-<id>`) y el píxel (`fbq('consent','revoke')`). No hace falta
   tocar el contenedor: los nombres de los eventos y las condiciones de consentimiento no cambiaron. Inventario real de
   cookies: `docs/cookies.md`.

## 4. GA4: DebugView, evento clave, dimensiones y embudo

**DebugView**: con la Vista previa de GTM abierta, GA4 → Administrar → **DebugView**. Deben aparecer `page_view`,
`paso_visto`, `inscripcion_exitosa`, etc., con sus parámetros.

**Evento clave (conversión)**:
1. GA4 → Administrar → **Eventos**. Cuando `inscripcion_exitosa` aparezca (puede tardar hasta 24 h), activar
   **Marcar como evento clave**. Si aún no aparece: Administrar → **Eventos clave → Nuevo evento clave** → nombre
   exacto `inscripcion_exitosa`.
2. Opcional: `inscripcion_enviada` como segundo evento clave (intención).

**Dimensiones personalizadas** (para poder filtrar por país y por paso). Administrar → **Definiciones personalizadas →
Crear dimensión personalizada**, ámbito **Evento**, nombre de la dimensión igual al parámetro:
- Imprescindibles: `paso_nombre`, `pais`, `sede`, `tipo`, `campo`, `ubicacion`, `boton_id`.
- Útiles: `tipo_pagina`, `paso_numero`, `origen`, `ultimo_paso`, `ciudad`.
Opcional `radicado` (solo si se va a cruzar con la base: es un identificador de la inscripción).
Las dimensiones empiezan a llenarse desde que se crean, no hacia atrás: crearlas antes de abrir el tráfico.

**GA4 cuenta solo a quienes aceptan la categoría Analítica.** Para el total de personas y el abandono real por paso,
usar el panel → **Embudo** (seguimiento propio, anónimo, sin cookies). GA4 sirve para fuentes, recorridos y clics.

**Exploración de embudo por pasos y por país**:
1. GA4 → **Explorar** → **Exploración del embudo**.
2. Pasos (cada uno «Evento» con condición de parámetro):
   1. Abre el formulario: `inscripcion_abierta`
   2. Ciudad: `paso_completado` con `paso_nombre` = `ubicacion`
   3. Datos personales: `paso_completado` con `paso_nombre` = `personales`
   4. Estudios: `paso_completado` con `paso_nombre` = `estudios`
   5. Sobre ti: `paso_completado` con `paso_nombre` = `perfil`
   6. Sociodemográficos: `paso_completado` con `paso_nombre` = `sociodemograficos`
   7. Información adicional: `paso_completado` con `paso_nombre` = `cierre`
   8. Resumen: `paso_completado` con `paso_nombre` = `resumen`
   9. Envía: `inscripcion_enviada`
   10. Confirmación: `inscripcion_exitosa`
   (El paso `acudiente` solo lo ven menores: no ponerlo en el embudo general; hacer otro embudo para menores si interesa.)
3. **Desglose**: dimensión `pais`. **Embudo abierto**: desactivado (que empiecen en el paso 1).
4. Para ver qué campos fallan: tabla libre con `paso_nombre` × `campo` y el evento `error_validacion`.
5. Para errores de envío: `error_envio` desglosado por `tipo` y `pais`.
6. Para los botones: informe libre con el evento `clic_boton` desglosado por `boton_id` (p. ej. cuántos tocan
   `anterior` en cada paso, o qué «Inscribirme» de la landing convierte más: `inscribirme_hero`, `inscribirme_nav`…).

## 5. Meta: probar eventos, API de conversiones, conversiones personalizadas y públicos

**a) Probar eventos del navegador**
1. Administrador de eventos → píxel **1363693481295330** → **Probar eventos** → URL del preview → Abrir sitio web.
2. Aceptar cookies: deben llegar **PageView** y **ViewContent** (en landings); al abrir el formulario,
   **InitiateCheckout** (pais); al enviar, **Lead** (pais, sede); al confirmar, **CompleteRegistration** (pais, sede).
3. Revisar que ningún evento lleve radicado ni datos del formulario; solo `pais` y `sede` (ej. `uy`, `paysandu`).
   **Ojo:** enviar una inscripción de prueba solo en un preview que use una base de pruebas, nunca la de producción.

**b) Token de la API de conversiones**
1. Administrador de eventos → píxel **1363693481295330** → **Configuración** → sección **API de conversiones** →
   **Generar token de acceso** (lo genera un administrador del Business Manager; queda asociado a un usuario del sistema).
2. Copiarlo una sola vez y guardarlo en Vercel como `META_CAPI_TOKEN` (**Sensitive**). No pegarlo en el chat, en el
   código ni en `.env.example`.
3. Para probar: **Probar eventos** → pestaña **API de conversiones** → copiar el **código de prueba** (`TEST…`) y
   ponerlo en Vercel **Preview** como `META_TEST_EVENT_CODE`. Redesplegar el preview, hacer una inscripción de prueba
   (con base de pruebas) aceptando cookies y ver que llega **CompleteRegistration** del servidor marcado como
   **Deduplicado** con el del navegador. Al terminar, borrar `META_TEST_EVENT_CODE`.
4. En **Descripción general** del píxel, CompleteRegistration debe mostrar «Navegador y servidor» y una
   **Calidad de coincidencia** (EMQ) aceptable con IP, navegador y fbp/fbc.

**c) Conversiones personalizadas** (Administrador de eventos → **Conversiones personalizadas** → Crear):
- «Inscripción Uruguay»: evento **CompleteRegistration**, regla `pais` = `uy`. Repetir por país al abrir cada uno.
- Opcional por sede: `sede` = `paysandu` / `colonia`.
- «Lead Uruguay»: evento **Lead**, `pais` = `uy` (señal más temprana para optimizar con poco volumen).

**d) Públicos personalizados** (Administrador de anuncios → **Públicos** → Crear → Público personalizado → Sitio web):
- **Inscripción incompleta**: personas que hicieron **InitiateCheckout** en los últimos 30 días **y excluir** a quienes
  hicieron **CompleteRegistration** en 180 días. Para remarketing hasta el cierre.
- **Visitó la landing sin abrir el formulario**: **ViewContent** 30 días, excluyendo **InitiateCheckout** 30 días.
- **Inscritos**: **CompleteRegistration** 180 días, para excluirlos de la pauta y como base de un público similar.
- Filtrar por país con la regla de parámetro `pais` = `uy` en cada uno.

**e)** Si Meta ofrece «Mejoras automáticas / Coincidencias avanzadas automáticas», dejarlas **desactivadas**: leerían
campos del formulario.
**f)** Rechazar cookies en una ventana privada: no debe llegar nada, ni del navegador ni del servidor.

## 6. Publicar

1. Con todo probado en el preview: GTM → **Enviar** → nombre de versión («Plan de medición 2027 · v1») → **Publicar**.
   Publicar el contenedor no afecta producción mientras producción no tenga `NEXT_PUBLIC_GTM_ID`.
2. Para producción (cuando se apruebe): merge de `feature/analitica`, agregar `NEXT_PUBLIC_GTM_ID` en Production,
   redesplegar y repetir la sección 3 en el dominio real.
3. Antes de producción: texto del banner y Política de privacidad definitivos (hoy el banner dice [PROVISIONAL] en el
   código y la política no menciona cookies de medición).

## 7. Detalle del contenedor (por si hay que crearlo a mano)

- **Variables de capa de datos** (versión 2), nombre «DLV - X» con clave `X`: pais, tipo_pagina, ubicacion, origen,
  ciudad, otra_ciudad, paso_numero, paso_nombre, campo, radicado, ultimo_paso, tipo, canal, requisito, marcado,
  direccion, consentimiento. Variable integrada: **Event**.
- **Activadores** (Evento personalizado):
  - CE - pagina_vista: `pagina_vista`.
  - CE - consentimiento aceptado: `consentimiento_actualizado` y DLV - consentimiento igual a `aceptado`.
  - CE - eventos del sitio (GA4): expresión regular
    `^(cta_inscribirme|cta_pais|cta_avisame|cta_redes|requisito_marcado|galeria_foto|aviso_apertura|inscripcion_abierta|pais_seleccionado|ciudad_seleccionada|paso_visto|paso_completado|error_validacion|inscripcion_enviada|inscripcion_exitosa|error_envio|inscripcion_abandonada|compartir)$`.
  - CE - view_content, CE - inscripcion_enviada, CE - inscripcion_exitosa: nombre exacto.
- **Etiquetas**:
  - GA4 - Etiqueta de Google: ID `G-WLP1YGG8Z5`, parámetro de configuración `send_page_view` = `false`, activador
    *Inicialización - Todas las páginas*, consentimiento `analytics_storage`.
  - GA4 - page_view: evento de GA4 `page_view`, ID `G-WLP1YGG8Z5`, parámetros pais y tipo_pagina; activadores
    CE - pagina_vista y CE - consentimiento aceptado; consentimiento `analytics_storage`.
  - GA4 - eventos del sitio: evento `{{Event}}`, ID `G-WLP1YGG8Z5`, parámetros = todas las DLV salvo tipo_pagina y
    consentimiento; activador CE - eventos del sitio; consentimiento `analytics_storage`.
  - Meta - PageView / ViewContent / InitiateCheckout / Lead / CompleteRegistration: HTML personalizado con el código
    base del píxel `1363693481295330` (se inicializa una sola vez) y `fbq('track', '<evento>', …)`:
    PageView y ViewContent sin parámetros; InitiateCheckout `{pais: {{DLV - pais}}}`; Lead
    `{pais: {{DLV - pais}}, sede: {{DLV - sede}}}`; CompleteRegistration lo mismo y además
    `{eventID: {{DLV - event_id}}}` como cuarto argumento (deduplicación con la API de conversiones).
    Activadores: CE - pagina_vista + CE - consentimiento aceptado / CE - view_content / CE - inscripcion_abierta /
    CE - inscripcion_enviada / CE - inscripcion_exitosa. Consentimiento `ad_storage` y `ad_user_data`.
  - Variables nuevas: DLV - sede y DLV - event_id. La etiqueta GA4 - eventos del sitio manda `sede` pero no `event_id`.

## 8. Recordatorios de inscripción (Entrega 2)

- Panel → **Incompletas**: quienes llegaron a Datos personales y no terminaron. Vista «Pendientes de recordatorio»
  (más de 24 h sin actividad y menos de 2 recordatorios). Elegir personas → **Enviar recordatorio** (correo por SES,
  con enlace para retomar que vence a los 7 días y enlace para no recibir más). «Copiar mensaje» arma el texto para
  WhatsApp. **Exportar a Excel** baja la lista con los filtros.
- En GA4, las visitas desde el recordatorio llegan con `utm_campaign=recordatorio`; en Meta, el público «Inscripción
  incompleta» (InitiateCheckout sin CompleteRegistration) complementa los recordatorios por correo.
- No hace falta ninguna variable nueva: usa SES (ya configurado) y `SESSION_SECRET` para firmar los enlaces.
