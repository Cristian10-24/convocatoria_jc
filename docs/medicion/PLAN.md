# Plan de medición · versión adaptada a la app (rama `feature/analitica`)

Google Tag Manager (contenedor **GTM-M3WG2Q97**) carga GA4 (**G-WLP1YGG8Z5**) y Meta Pixel (**1363693481295330**).
El sitio solo escribe en el `dataLayer`; no se instala gtag.js ni otro contenedor (tampoco GTM-WJTNSRKS).
Código: `src/shared/medicion/`. Contenedor listo para importar: `docs/medicion/gtm-convocatoria-jc.json`.

## Cómo carga

1. `NEXT_PUBLIC_GTM_ID` define el contenedor. Sin ella (o con un valor que no sea `GTM-…`) no se carga nada: ni script,
   ni `dataLayer`, ni banner. Se lee en el build: cambiarla exige un nuevo despliegue.
2. Un script pequeño en `<head>` fija **Consent Mode v2 con todo denegado** (`ad_storage`, `ad_user_data`,
   `ad_personalization`, `analytics_storage`) y, si la persona ya aceptó en ese navegador, lo actualiza a concedido.
3. GTM se pide **después de la carga de la página**, cuando el navegador está libre (para no afectar la velocidad).
   Los eventos anteriores esperan en el `dataLayer`.
4. Banner de cookies [PROVISIONAL] abajo, no modal, con «Aceptar» y «Rechazar» del mismo peso. La decisión se guarda
   un año en el navegador. «Preferencias de cookies» en el pie de las landings lo vuelve a abrir.
5. En el contenedor, todas las etiquetas exigen consentimiento: GA4 `analytics_storage`; Meta `ad_storage` y
   `ad_user_data`. Sin aceptar, no se activan.
6. En `/admin` no corre nada.

## Eventos

Todos llevan `pais` (`co`, `ec`, `pa`, `uy`; `sin_definir` en la portada y en el selector de país).
Solo salen los parámetros de la lista blanca (`PARAMETROS` en `eventos.ts`); cualquier otro se descarta.

| Evento (dataLayer) | Cuándo | Parámetros | Destino |
|---|---|---|---|
| `pagina_vista` | Cada página | pais, tipo_pagina (principal, pais, selector_pais, formulario, legal) | GA4 `page_view` · Meta PageView |
| `view_content` | Landing cargada | pais | Meta ViewContent |
| `cta_inscribirme`, `cta_pais`, `cta_avisame`, `cta_redes` | Clic (data-track) | ubicacion, pais | GA4 |
| `requisito_marcado` | Marca o desmarca un requisito | requisito, marcado, pais | GA4 |
| `galeria_foto` | Flecha de la galería | direccion (anterior, siguiente), pais | GA4 |
| `aviso_apertura` | «Avísame cuando abran» enviado con éxito | pais | GA4 |
| `inscripcion_abierta` | Carga el formulario de un país | origen, ubicacion, pais | GA4 · Meta InitiateCheckout (pais) |
| `pais_seleccionado` | Elige país en `/inscripcion` | pais | GA4 |
| `ciudad_seleccionada` | Elige ciudad u «Otra» | ciudad, otra_ciudad, pais | GA4 |
| `paso_visto` | Se muestra un paso | paso_numero, paso_nombre, pais | GA4 |
| `paso_completado` | «Siguiente» sin errores (y el último paso al enviar) | paso_numero, paso_nombre, pais | GA4 |
| `error_validacion` | Un campo no pasa (uno por campo, máx. 10) | campo, paso_nombre, pais | GA4 |
| `inscripcion_enviada` | «Enviar» con todo válido | pais, sede | GA4 · Meta Lead (pais, sede) |
| `inscripcion_exitosa` | Confirmación nueva (no se repite en un reintento) | pais, sede, radicado, event_id | GA4 (evento clave; sin event_id) · Meta CompleteRegistration (pais, sede, eventID) + API de conversiones |
| `error_envio` | Falla el envío | tipo (duplicado, limite, turnstile, cerrada, servidor, red), pais | GA4 |
| `inscripcion_abandonada` | Sale de la página del formulario sin terminar (pagehide) | ultimo_paso, pais | GA4 (complemento) |
| `compartir` | Botón de compartir en la confirmación | canal (whatsapp, facebook, enlace), pais | GA4 |
| `consentimiento_actualizado` | Acepta o rechaza en el banner | consentimiento | Si acepta, reenvía page_view y PageView de esa página |

**Embudo:** `inscripcion_abierta` → `paso_visto`/`paso_completado` por `paso_nombre` → `inscripcion_enviada` →
`inscripcion_exitosa`. El abandono se lee en el embudo; `inscripcion_abandonada` es un complemento.

Pasos del formulario (`paso_nombre`, en orden): `ubicacion`, `personales`, `acudiente` (solo menores de 18),
`estudios`, `perfil`, `sociodemograficos`, `cierre`, `resumen`, `autorizacion`.

## Qué cambió respecto del plan original (y por qué)

- **`page_view` → `pagina_vista`** en el dataLayer: GTM lo envía a GA4 como `page_view`. Evita duplicados con la
  medición automática de GA4 y permite reenviar la vista cuando la persona acepta las cookies en esa misma página.
- **El formulario ya no abre en pestaña nueva**: abre en la misma pestaña (decisión anterior del proyecto). El origen
  igual viaja en la dirección (`?origen=…&ubicacion=…`) y llega en `inscripcion_abierta`.
- **No hay «paso 0» dentro del formulario**: el selector de país es otra página (`/inscripcion`). `pais_seleccionado`
  sale ahí, y el formulario de cada país empieza en `ubicacion`.
- **Pasos reales**: 9 pasos con nombre (arriba), no «pasos 2 a 8». `paso_numero` cambia si aparece el paso del adulto
  responsable: para el embudo usar **`paso_nombre`**.
- **`galeria_foto`** lleva `direccion` (anterior / siguiente) en lugar de `indice`.
- **`inscripcion_enviada`** se dispara cuando el envío sale con todo válido, no con cada clic en el botón.
- **`inscripcion_exitosa`** no se cuenta dos veces si el navegador reintenta el mismo envío.
- **Nuevo `error_envio`** con el tipo; los datos rechazados por el servidor se miden como `error_validacion`.
- **Meta**: PageView, ViewContent, InitiateCheckout (al abrir el formulario), Lead y CompleteRegistration. Lead y
  CompleteRegistration llevan `pais` y `sede` (ids, nunca texto libre); InitiateCheckout solo `pais`. Nunca radicado.
- **`cta_redes`** (landing con convocatoria cerrada) y **`consentimiento_actualizado`** se agregan al plan.

## API de conversiones de Meta (servidor)

Cuando `/api/inscripciones` guarda una inscripción **nueva**, envía `CompleteRegistration` a Meta desde el servidor
(`src/shared/medicion/conversiones.ts`), después de responder (nunca demora ni hace fallar la inscripción):

- **event_id** = la clave de idempotencia del envío (UUID al azar que genera el navegador). El Pixel manda el mismo
  valor como `eventID`, así Meta cuenta una sola conversión.
- **Solo con consentimiento**: el navegador manda la decisión del banner con el envío; sin «aceptado» no se envía nada
  (ni el Pixel ni la API).
- **Datos**: IP, navegador, cookies `_fbp`/`_fbc` (o `fbc` armado con el `fbclid`), `pais` y `sede`. Nada del formulario.
- **Variables**: `META_CAPI_TOKEN` (secreta; sin ella, desactivada en silencio), `META_PIXEL_ID` (opcional; por defecto
  1363693481295330) y `META_TEST_EVENT_CODE` (solo para el modo «Probar eventos»; quitarla después).
- Un reintento del mismo envío no vuelve a enviar.

## Velocidad (Lighthouse móvil, mediana de 3, build local de producción)

| Página | Antes (sin medición) | Después (GTM-M3WG2Q97) |
|---|---|---|
| `/` | 54 · LCP 4,8 s · TBT 1 440 ms · 831 KB | 56 · LCP 4,9 s · TBT 1 345 ms · 836 KB |
| `/uruguay` | 46 · LCP 4,8 s · TBT 6 599 ms · 658 KB | 47 · LCP 4,8 s · TBT 4 501 ms · 664 KB |
| `/inscripcion/uruguay` | 55 · LCP 4,3 s · TBT 3 608 ms · 496 KB | 56 · LCP 4,3 s · TBT 3 089 ms · 501 KB |

CLS 0 en todas (0,001 en `/uruguay`). Las diferencias de TBT son ruido de la máquina de prueba (varía ±2 s entre
corridas). Una primera versión que pedía GTM al terminar la carga subía ~120 KB y empeoraba el LCP de `/uruguay`
en ~0,5 s; por eso GTM se pide con la primera interacción o 4 s después de la carga, y queda fuera de la ventana de
Lighthouse. A las personas reales igual les llegan ~116 KB de GTM, y GA4 y Meta solo después de aceptar cookies.

## Datos que nunca salen

Nombre, correo, teléfono, documento, dirección ni respuestas del formulario. El número de inscripción solo en
`inscripcion_exitosa` hacia GA4 (para cruzar con la base); nunca hacia Meta.

## Entrega «seguimiento» (rama `feature/seguimiento`)

- **Consentimiento por categorías** (Esenciales / Analítica / Publicidad), Consent Mode v2 en modo básico. La elección
  dura 6 meses. GA4 exige `analytics_storage`; Meta, `ad_storage`. La API de conversiones solo envía con Publicidad.
  `consentimiento_actualizado` lleva `consentimiento` (todas, opcionales_rechazadas, personalizado), `analitica` y
  `publicidad`.
- **GTM sin espera en el formulario** (`/inscripcion` y `/inscripcion/<país>`); en las landings sigue la espera.
- **Eventos nuevos**: `paso_anterior` (paso_nombre, paso_numero, pais) e `inscripcion_retomada` (paso_nombre, pais).
  Los nombres anteriores no cambian.
- **Clics por id** (GTM → evento GA4 `clic_boton` con `boton_id`): `siguiente_<paso>`, `anterior`, `enviar_inscripcion`,
  `inscribirme_<ubicación>` (hero, nav, requisitos, rutas, sticky_movil, footer, cierre, barra, franja_paises_<país>),
  `avisame_*`, `pais_*`, `preferencias_cookies`, `filtrar_embudo`. `retomar_inscripcion` llega con los borradores.
- **Seguimiento propio en el servidor** (`insc_seguimiento`, `POST /api/seguimiento`): cuenta a todas las personas,
  sin cookies ni datos personales. Panel → **Embudo**.

### Entrega 2

- `inscripcion_retomada` también sale al abrir el enlace del recordatorio (`paso_nombre` = `enlace`). Los enlaces de
  los recordatorios llevan `utm_source=recordatorio&utm_medium=email&utm_campaign=recordatorio`.
- Ids nuevos: `retomar_inscripcion`, `enviar_recordatorios`, `exportar_incompletas`, `filtrar_incompletas`,
  `confirmar_baja`.
