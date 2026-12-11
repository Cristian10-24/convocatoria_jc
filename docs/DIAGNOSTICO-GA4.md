# Diagnóstico: por qué GA4 muestra ~10 personas cuando entraron más de 300

Revisado el 2026-12-11 sin cambiar nada, sobre producción (solo lectura de páginas públicas y del contenedor publicado).

## Lo que está bien

- Producción carga **GTM-M3WG2Q97** en las landings y en el formulario (`NEXT_PUBLIC_GTM_ID` configurada).
- El contenedor **está publicado** (versión 3) y tiene GA4 **G-WLP1YGG8Z5**, el Pixel, `pagina_vista`, `paso_visto`,
  `inscripcion_exitosa` y las condiciones de consentimiento. No hay «cambios sin publicar» que expliquen la caída.

## Causas, de mayor a menor peso

1. **Consentimiento en modo básico (la causa principal).** Cada etiqueta de GA4 exige `analytics_storage`. Hasta que
   la persona toca «Aceptar», GA4 **no envía nada** (ni siquiera pings sin cookies). Quien rechaza, ignora el banner o
   se va sin decidir no existe para GA4. Con un banner abajo, fácil de ignorar en el celular, y una audiencia que
   entra desde Instagram/WhatsApp con prisa, es normal que acepte una minoría. GA4 nunca podrá contar a todos: por
   eso la Entrega 1 agrega un seguimiento propio, anónimo y sin cookies, en el servidor.
2. **Lo que pasa antes de aceptar se pierde.** Si la persona acepta en el paso 3, GA4 recibe la vista de página que se
   reenvía al aceptar, pero no `inscripcion_abierta` ni los `paso_visto`/`paso_completado` anteriores: el embudo de GA4
   queda incompleto aun para quienes aceptan.
3. **Retraso de GTM de 4 s.** GTM se pedía con la primera interacción o 4 s después de la carga. Quien rebota antes
   (o abre y cierra el formulario) no llega a GA4 aunque haya aceptado antes. En el formulario hay interacción casi
   siempre, pero en las landings de pauta pesa. Se corrige: en el formulario GTM carga de inmediato.
4. **El banner tapaba el botón «Siguiente» en el celular** (los dos abajo). Muchas personas lo cierran rápido o lo
   esquivan sin decidir: cuenta como «no aceptó».
5. **Bloqueadores y navegadores con protección de rastreo** (Safari, Brave, Samsung Internet con bloqueo, Firefox
   estricto) bloquean `googletagmanager.com` y `google-analytics.com`: entre el 10 % y el 30 % según la audiencia.
6. **Plazos de GA4.** Los informes estándar tardan 24–48 h; las dimensiones personalizadas solo se llenan desde que se
   crean (no hacia atrás). Si `pais` o `paso_nombre` se registraron tarde, los datos anteriores no se pueden desglosar.
   Esto no baja el total de usuarios, pero sí lo que se ve por paso o país.
7. **Comparación entre fuentes.** «Más de 300» probablemente viene de otra fuente (visitas de Meta, clics del anuncio
   o la base de inscripciones). Los clics de Meta cuentan toques al anuncio, no páginas cargadas: siempre son más.

## Qué se hace

- Seguimiento propio en el servidor (colección `insc_seguimiento`): cuenta a todas las sesiones, sin cookies ni datos
  personales; el panel muestra el embudo por paso, país, sede y campaña.
- Banner por categorías (Esenciales / Analítica / Publicidad) con tres botones del mismo peso y sin tapar «Siguiente».
- GTM sin retraso en el formulario.
- GA4 seguirá mostrando solo a quienes aceptan analítica: usarlo para comportamiento y fuentes, y el panel para totales.
