# Decisiones (rama `feature/meta-y-velocidad`)

Decisiones tomadas sin consulta durante el trabajo autónomo. Cada una se puede revertir.

## Tarea 1 · Meta

1. **event_id = clave de idempotencia del envío** (UUID al azar que ya generaba el navegador). Es la misma en el Pixel
   y en la API de conversiones, no se puede ligar a una persona y no expone el número de inscripción a Meta.
2. **Sin consentimiento no se envía nada a la API de conversiones.** El pedido decía incluir IP, navegador y _fbp/_fbc
   solo con consentimiento; sin esos datos Meta rechaza los eventos de sitio web (el navegador es obligatorio) y el
   banner promete «con tu permiso». Por eso, sin «aceptado», no hay envío del servidor (tampoco del Pixel).
3. **La decisión del banner viaja con el envío** (`consentimiento` en el sobre de `/api/inscripciones`). Es lo que la
   persona eligió en ese navegador; el servidor no puede leer `localStorage`.
4. **Solo inscripciones nuevas**: un reintento del mismo envío (respuesta 200 «ya existía») no vuelve a enviar.
5. **`sede` solo como id** (`paysandu`, `colonia`…): en el navegador se manda solo si coincide con una sede del país;
   en el servidor sale de la inscripción guardada. Nunca texto escrito por la persona.
6. **`fbc`**: se usa la cookie `_fbc`; si no existe, se arma con el `fbclid` de la visita (`fb.1.<ms>.<fbclid>`).
7. **InitiateCheckout** se dispara con `inscripcion_abierta` (al cargar el formulario de un país), solo con `pais`.
8. **Graph API v27.0** (la vigente en la documentación de Meta). Timeout de 5 s; los errores se registran solo con el
   código de Meta, nunca con el token ni el evento.
9. **`META_PIXEL_ID` opcional** (por defecto 1363693481295330) y **`META_TEST_EVENT_CODE`** para usar el modo
   «Probar eventos» sin contaminar los datos reales.
10. **`leerCookie` en `shared/http`**: la ruta de inscripciones necesita leer `_fbp`/`_fbc` y un módulo no puede
    importar de `auth`.
11. **El contenedor de GTM se regeneró** con el mismo generador (8 etiquetas, 7 activadores, 19 variables).
    GA4 recibe `sede` pero no `event_id`.

## Tarea 2 · Velocidad

Tabla completa por ciclo en `docs/rendimiento.md`.

12. **Animaciones decorativas infinitas de /uruguay en pausa hasta 2,5 s después de la carga** (o la primera
    interacción). Se ven quietas en su primer cuadro y luego igual que antes; sin JavaScript corren igual.
13. **No se incrusta el CSS** (`inlineCss`): no mejoró la métrica principal y triplicó el HTML de /uruguay.
14. **No se cambió la entrada del texto del inicio de /uruguay** (ciclo 1 revertido): no movió el LCP.
15. **Página de espera del formulario con texto real** (logo, país y título del primer paso) en lugar de un esqueleto
    vacío. Si la persona retoma un borrador en otro paso, ve un instante el título del primer paso antes del suyo.
16. **Me detuve tras el ciclo 4** sin llegar a la meta: el resto lo impide la medición local (ver rendimiento.md),
    no hay más ganancias de código sin cambiar el diseño o la arquitectura del formulario.
17. **Preview de Vercel no verificado**: tiene protección de acceso y pide iniciar sesión en Vercel. No envié
    inscripciones ni entré al panel. La verificación local del build de producción (landings, carga del formulario,
    eventos sin enviar) sí se hizo.
