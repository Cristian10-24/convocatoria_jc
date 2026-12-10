# Guía: GTM, GA4 y Meta Pixel para la convocatoria

IDs: GTM **GTM-M3WG2Q97** · GA4 **G-WLP1YGG8Z5** · Meta Pixel **1363693481295330**.
Plan de eventos: `docs/medicion/PLAN.md`. Contenedor: `docs/medicion/gtm-convocatoria-jc.json`.

## 1. Variables de entorno en Vercel

| Variable | Valor | Entornos |
|---|---|---|
| `NEXT_PUBLIC_GTM_ID` | `GTM-M3WG2Q97` | **Preview** primero. Production solo cuando se apruebe el paso a producción. |

- Es la única variable nueva. GA4 y Meta viven dentro del contenedor, no en Vercel.
- Se lee en el build: después de crearla o cambiarla hay que volver a desplegar (Redeploy).
- Sin ella no se carga nada (ni GTM ni el banner). Sirve como interruptor de emergencia: borrarla y redesplegar.
- Agregarla también a `.env.example` (sin valor) para documentarla.

## 2. Importar el contenedor en GTM

1. tagmanager.google.com → contenedor **GTM-M3WG2Q97** → **Administrar** → **Importar contenedor**.
2. Archivo: `gtm-convocatoria-jc.json`. Espacio de trabajo: **Nuevo** (nombre: «Importación plan de medición»).
3. Opción de importación: **Combinar** → **Renombrar** etiquetas, activadores y variables en conflicto (si el contenedor
   está vacío, da igual). Confirmar.
4. Revisar que quedaron:
   - **Etiquetas (7)**: GA4 - Etiqueta de Google · GA4 - page_view · GA4 - eventos del sitio · Meta - PageView ·
     Meta - ViewContent · Meta - Lead · Meta - CompleteRegistration.
   - **Activadores (6)**: CE - pagina_vista · CE - consentimiento aceptado · CE - eventos del sitio (GA4) ·
     CE - view_content · CE - inscripcion_enviada · CE - inscripcion_exitosa.
   - **Variables**: 17 «DLV - …» (capa de datos) y la integrada **Event** activada.
5. En cada etiqueta → **Configuración avanzada → Configuración de consentimiento**: debe decir «Requerir consentimiento
   adicional»: GA4 con `analytics_storage`; Meta con `ad_storage` y `ad_user_data`. Así no se activan sin aceptar.
6. Si la importación falla o falta algo, crearlo a mano con la misma lista (la sección 7 tiene el detalle).

## 3. Probar con Vista previa de GTM (antes de publicar)

1. En GTM → **Vista previa** → URL del **preview de Vercel** de la rama `feature/analitica` (ej. `/uruguay`).
2. En la página: aparece el banner. **Sin aceptar**: en Tag Assistant las etiquetas figuran como *bloqueadas por
   consentimiento* y la pestaña **Consentimiento** muestra todo en `Denied`.
3. Tocar **Aceptar**: llega `consentimiento_actualizado`, el consentimiento pasa a `Granted` y se disparan
   *GA4 - page_view* y *Meta - PageView*.
4. Recorrer: clic en «Inscribirme» (`cta_inscribirme` con `ubicacion`) → formulario (`inscripcion_abierta`,
   `paso_visto`) → «Siguiente» con un campo vacío (`error_validacion` con `campo`) → completar pasos
   (`paso_completado`) → enviar (`inscripcion_enviada`, `inscripcion_exitosa`).
   Para probar el envío usar datos falsos y borrar después esa inscripción del panel (o usar un entorno de pruebas).
5. En cada evento, la pestaña **Capa de datos** no debe mostrar nombre, correo, teléfono ni documento.
6. Probar **Rechazar** en una ventana privada: ninguna etiqueta debe activarse.

## 4. GA4: DebugView, evento clave, dimensiones y embudo

**DebugView**: con la Vista previa de GTM abierta, GA4 → Administrar → **DebugView**. Deben aparecer `page_view`,
`paso_visto`, `inscripcion_exitosa`, etc., con sus parámetros.

**Evento clave (conversión)**:
1. GA4 → Administrar → **Eventos**. Cuando `inscripcion_exitosa` aparezca (puede tardar hasta 24 h), activar
   **Marcar como evento clave**. Si aún no aparece: Administrar → **Eventos clave → Nuevo evento clave** → nombre
   exacto `inscripcion_exitosa`.
2. Opcional: `inscripcion_enviada` como segundo evento clave (intención).

**Dimensiones personalizadas** (para poder filtrar por país y por paso). Administrar → **Definiciones personalizadas →
Crear dimensión personalizada**, ámbito **Evento**, una por parámetro:
`pais`, `tipo_pagina`, `paso_nombre`, `paso_numero`, `ubicacion`, `origen`, `campo`, `tipo`, `ultimo_paso`, `ciudad`.
Opcional `radicado` (solo si se va a cruzar con la base: es un identificador de la inscripción).
Las dimensiones empiezan a llenarse desde que se crean, no hacia atrás: crearlas antes de abrir el tráfico.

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

## 5. Meta: probar eventos

1. Administrador de eventos → píxel **1363693481295330** → **Probar eventos** → URL del preview → Abrir sitio web.
2. Aceptar cookies: deben llegar **PageView** y **ViewContent** (en landings). En el formulario, al enviar: **Lead**;
   al confirmar: **CompleteRegistration**.
3. Revisar que ningún evento lleve parámetros (ni radicado ni datos del formulario).
4. Rechazar cookies en una ventana privada: no debe llegar nada.
5. Si Meta ofrece «Mejoras automáticas / Coincidencias avanzadas automáticas», dejarlas **desactivadas**: leerían
   campos del formulario.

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
  - Meta - PageView / ViewContent / Lead / CompleteRegistration: HTML personalizado con el código base del píxel
    `1363693481295330` (se inicializa una sola vez) y `fbq('track', '<evento>')` sin parámetros; activadores
    CE - pagina_vista + CE - consentimiento aceptado / CE - view_content / CE - inscripcion_enviada /
    CE - inscripcion_exitosa; consentimiento `ad_storage` y `ad_user_data`.
