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

# Decisiones (rama `feature/seguimiento`, Entrega 1)

La rama sale de `feature/meta-y-velocidad` (no estaba en main) para no perder la API de conversiones ni la velocidad.

18. **Diagnóstico** en `docs/DIAGNOSTICO-GA4.md`: producción ya carga GTM y el contenedor está publicado; la causa
    principal es el consentimiento en modo básico (sin aceptar, GA4 no envía nada) más el retraso de GTM y el banner
    sobre «Siguiente».
19. **Porcentaje de avance** = pasos completados / total de pasos del recorrido de esa persona (el paso del adulto
    responsable cuenta solo para menores). Paso 1 = 0 %. La barra nunca queda vacía del todo (mínimo visual 3 %).
20. **Lista lateral**: solo los pasos completados y el actual; el resumen del final sigue mostrando todos los pasos.
21. **«Menos de 10 minutos»** se quitó también del paso 0 (selector de país).
22. **ids de botones**: la acción sale del `data-track` (`cta_inscribirme` → `inscribirme_<ubicación>`); los
    «Inscribirme» del carrusel comparten `inscribirme_hero` (solo uno se ve a la vez; la diapositiva sigue en
    `ubicacion`). `retomar_inscripcion` se usará en el botón de retomar de la Entrega 2 (hoy no existe ese botón).
23. **GTM inmediato** en `/inscripcion` y `/inscripcion/<país>`; en las landings se mantiene la espera (velocidad).
24. **Banner**: arriba en el celular en las páginas del formulario (abajo está «Siguiente»); en las landings sigue
    abajo. «Configurar» abre la vista de categorías en la misma barra (no modal). Al abrir «Preferencias de cookies»
    se muestra directo la configuración con la elección actual.
25. **Elección v2** en `localStorage` (`jc_consentimiento_v2`, 6 meses). La elección de la versión anterior (aceptar o
    rechazar todo) se vuelve a preguntar una vez, para que la persona elija por categoría.
26. **Textos del banner** con tú/vos según el país de la página (`/uruguay` y `/inscripcion/uruguay` en voseo). /privacidad
    es una sola página para los 4 países y va en tú (como la política oficial).
27. **Anexo de cookies en /privacidad** (`#cookies`): complementa la política oficial DE-010-D sin modificarla.
    Duraciones de Google y Meta: las que publica cada proveedor (revisarlas si cambian).
28. **Seguimiento propio**: colección `insc_seguimiento` (prefijo del módulo inscripción). Un documento por sesión
    (UUID al azar en sessionStorage, se pierde al cerrar la pestaña). Sin IP ni navegador guardados: solo el tipo de
    dispositivo (móvil, tableta, escritorio). Borrado automático 1 año después de la última actividad.
29. **Envío con sendBeacon en `text/plain`** (tipo «simple», sin restricciones del navegador); el servidor lo lee como
    JSON y lo valida con zod. Acepta la petición si el Origin es el sitio, o si no hay Origin pero el navegador marca
    `Sec-Fetch-Site: same-origin`. Límite: 3000 eventos por IP cada 15 minutos (colegios con IP compartida).
30. **«Iniciadas»** = sesiones que completaron al menos un paso; **«incompletas»** = iniciadas − finalizadas;
    **conversión** = finalizadas / abrieron. **Finalizada** la marca también el servidor al guardar la inscripción
    (la sesión viaja en el envío), aunque el navegador no alcance a avisar.
31. **UTM en la inscripción**: se suma `utm_id` al campo `origen` que ya existía (junto a los otros UTM y `ubicacion`).
    No se cambió ningún campo existente.
32. **Embudo en el panel** (`/admin/embudo`): mismos roles que el tablero (`ver_panel`) y el mismo alcance por país.
    Los nombres de los campos con error se muestran con la etiqueta de la pregunta.
33. **GTM**: los clics por id usan una variable «JS - id del boton» (el id del botón o enlace más cercano a lo tocado,
    porque el toque puede caer en el ícono). Meta exige solo `ad_storage` (antes también `ad_user_data`).

# Decisiones (rama `feature/seguimiento`, Entrega 2)

34. **Borradores** en `insc_borradores`, uno por convocatoria, país y correo. Se guardan desde que la persona completa
    Datos personales (al mostrarse el paso siguiente) y se actualizan en cada paso nuevo (último paso y fecha). Solo
    nombres, apellidos, correo y WhatsApp (en formato internacional), país, sede (id), UTM y último paso.
35. **El id no alcanza**: la API de borradores no devuelve datos nunca; para precargar hace falta un enlace firmado
    (HMAC con `SESSION_SECRET`, propósito «retomar», vence a los 7 días). La baja usa otra firma (propósito «baja»,
    1 año) y pide confirmar con un botón (los escáneres de correo abren enlaces sin que nadie los toque).
36. **Completado**: al guardar la inscripción, el borrador del mismo país y correo pasa a «completado» y no vuelve a
    «incompleto». Se hace en un módulo aparte (`borradores/completar.ts`) que no carga las definiciones de los países,
    para que un país con su configuración rota no afecte la inscripción de los demás (lo detectó la prueba de
    aislamiento).
37. **TTL**: `expiraEn` = fin del día de cierre del país (su zona horaria) + 60 días. Sin fecha de cierre configurada:
    120 + 60 días desde la última actividad.
38. **Aviso** en Datos personales, junto a «Siguiente», con enlace a `/privacidad#borradores` (anexo nuevo).
39. **Retomar**: el enlace lleva `?retomar=<token>` y UTM `recordatorio/email`. Al abrirlo se quita el token de la
    dirección, se precargan los datos de contacto y aparece «¡Hola de nuevo!» con el botón «Continuar mi inscripción»
    (`retomar_inscripcion`), que va al primer paso que falta. La ciudad y el resto del formulario se completan de nuevo
    (no se guardan en el borrador). Se registra `inscripcion_retomada` en GA4 y en el seguimiento propio.
40. **Panel → Incompletas**: permiso `ver_inscritos` (son datos de contacto) y alcance por país. Exportar exige
    `exportar` y queda en la auditoría. **Enviar recordatorios**: permiso `enviar_recordatorios`; también queda en la
    auditoría. Desde la decisión 52, los dos permisos son solo de Administración.
41. **Recordatorios**: máximo 2 enviados con éxito por persona; un envío fallido queda registrado pero no cuenta. Nunca
    a quien completó ni a quien pidió la baja. Un registro «tomado» durante el envío evita mandar dos a la vez.
    Sin las variables de SES no se envía nada y el panel lo avisa.
42. **«Completaron después de un recordatorio»** = borradores completados cuya fecha de completado es posterior al
    primer recordatorio enviado.
43. **WhatsApp manual**: «Copiar mensaje» arma el texto con el nombre y un enlace para retomar recién firmado (7 días).

## Aviso de cookies 2027 y continuidad del formulario (rama feature/cookies-y-continuidad)

44. **Aviso de cookies nuevo** (diseño aprobado «Aviso de cookies, Jóvenes creaTIvos 2027»): reemplaza la decisión 24.
    Escritorio: flotante abajo a la derecha (440 px). Celular: abajo a lo ancho; en el formulario, encima de la barra de
    «Siguiente» (80 px). Sin botón de cerrar. El panel de preferencias es un `<dialog>` modal (640 px; pantalla completa
    en el celular). Textos en `shared/medicion/textosConsentimiento.ts`.
45. **Versión del aviso**: la elección guarda `v` (`VERSION_AVISO` = edición del aviso + hash de la lista de cookies). Si
    cambia el texto (`EDICION_AVISO`) o el inventario, se vuelve a preguntar. Al publicar esta versión se pregunta a todos
    una vez (las elecciones anteriores no tienen `v`).
46. **Quitar un permiso**: se borran las cookies de esa categoría de nuestro dominio en todas las variantes de dominio
    (GA4 usa el dominio padre), se corta GA4 con `ga-disable-<id>` y el píxel con `fbq('consent','revoke')`. Las cookies
    de categorías apagadas se borran siempre al guardar (también las de una elección vieja).
47. **Inventario único** (`shared/medicion/cookies.ts`): de ahí salen las tablas del panel y del anexo de /privacidad
    (allí «Esenciales», en el aviso «Necesarias»). Escaneo real en `docs/cookies.md`.
48. **Avance en el dispositivo** (`localStorage`, `convocatoria:avance:<país>`): respuestas + paso + id del borrador, 7 días
    desde el último guardado. Sin género, poblaciones ni ingresos (se vuelven a pedir). Se guarda al cambiar de paso, al
    escribir (500 ms) y al salir de la página. En la misma pestaña (recarga o vuelta de /privacidad) se retoma solo; en
    una visita nueva se pregunta «Continuar donde quedé» / «Empezar de nuevo». Reemplaza el avance en sessionStorage
    (se migra una vez).
49. **Retomar con el enlace**: el borrador del servidor guarda `idLocal` (el mismo id). Si el dispositivo tiene ese
    avance (o uno con el mismo correo), se restaura completo en el último paso alcanzado; si no, se precargan los datos
    de contacto y «Continuar mi inscripción» lleva al primer paso que falta (ir directo al último paso con el resto vacío
    rebotaría al enviar).
50. **Política sin salir del formulario**: dentro del formulario, los enlaces a /privacidad (también los del aviso de
    cookies) abren un `<dialog>` con el mismo documento (se pide /privacidad y se toma `main.lg-doc`). En /privacidad,
    si hay una inscripción en curso en ese navegador (`convocatoria:retorno`), el botón dice «Volver a mi inscripción»
    y lleva a `/inscripcion/<país>?continuar=1`, que restaura el avance sin preguntar.

51. **Ajustes tras revisar el preview**: «Empezar de nuevo» existe solo en la tarjeta de inscripción sin terminar y
    siempre pide confirmación con un `<dialog>` propio (`src/shared/ui/DialogoConfirmar.tsx`, foco inicial en
    «Cancelar»); solo al confirmar se borra el avance local. Los dos avisos de datos guardados se unen en uno, solo en
    el paso de Datos personales. En el panel de cookies el pie se ordena en el código según el tamaño de pantalla (en
    celular «Aceptar todas», «Guardar», «Solo necesarias»), sin tabindex. Los nombres técnicos de cookies van en
    monoespaciada y sin partirse; las dos claves locales de Meta pasan a filas propias.

## Asegurar la convocatoria, etapa 1 (rama feature/etapa-1-asegurar)

52. **Exportar y enviar correos, solo Administración** (Fundación, 21 dic. 2026). Coordinación y Consulta ven las listas
    de sus países, pero no descargan archivos ni envían recordatorios. El servidor responde 403 y el panel no muestra
    los botones. «Copiar mensaje» de WhatsApp sigue disponible: no envía nada por sí solo.
53. **Prórroga del cierre** (`prorrogaHoras`, `inscripcion/plazo.ts`). La convocatoria cierra a la medianoche y, durante
    las horas configuradas, solo envía quien ya había empezado. La hora de inicio la prueba el servidor: un pase
    firmado que el formulario recibe al abrirse, el borrador de ese correo o la sesión de seguimiento. `iniciadoEn` no
    cuenta porque viene del navegador. La inscripción guarda `prorroga` con la prueba usada. Límite conocido: un pase
    se podría compartir, pero solo permite pasar por las mismas validaciones durante esas horas.
54. **Copias de seguridad** (`modules/respaldo`). Toda la base, comprimida y cifrada con una clave pública, a un destino
    externo. La app no puede abrir, leer ni borrar copias. Quedan desactivadas hasta tener sus variables. No es una foto
    de un instante: con una copia cada 30 minutos se podrían perder hasta 30 minutos de inscripciones.
55. **La tarea programada no está en el repositorio todavía**: falta crear `vercel.json`, porque el plan gratuito de
    Vercel solo admite tareas diarias y una de cada 30 minutos puede hacer fallar el despliegue. Se agrega con el plan
    de pago activo (texto listo en `docs/operacion/copias-de-seguridad.md`).
56. **Alertas** (`shared/alertas`). La app avisa por correo lo que ella misma ve fallar, sin repetir la misma alerta y sin
    datos de personas. Si se cae completa no puede avisar: de eso se encarga un monitor externo sobre `/api/salud`.
57. **Copias provisionales desde un equipo, hacia Google Drive** (Fundación, 21 dic. 2026). El plan de pago de Vercel se
    activa una semana antes de abrir, y Uruguay ya recibe inscripciones. Mientras tanto, una tarea de Windows copia cada
    hora con el mismo cifrado (`npm run respaldo:instalar`) y Drive para escritorio sube el archivo. Se eligió porque no
    exige publicar, ni plan de pago, ni credenciales de Google. Usa un usuario de Mongo de solo lectura. Depende de que
    ese equipo esté encendido: no reemplaza la copia automática.
58. **Paquetes con avisos de seguridad** (21 dic. 2026). `npm audit` pasa de 14 avisos a 0. `mongodb` sube a 7.10 y
    `mongodb-memory-server` (solo pruebas) a 12. ExcelJS no publica una versión que corrija sus dependencias, así que
    `overrides` en `package.json` fuerza `unzipper` y `uuid`. Al actualizar ExcelJS, revisar si aún hacen falta.

## Control de países desde el panel (rama feature/control-paises)

59. **El estado de cada país se guarda en la base** (`conv_paises`, `shared/convocatoria/almacen.ts`) y se cambia en
    /admin/paises, solo Administración. Un país sin nada guardado sigue con `CONVOCATORIA_CONFIG`: publicar esta versión no
    cambia nada por sí solo. Desde el primer cambio en el panel, la variable deja de mandar para ese país (`etapa` y
    `acciones` siguen saliendo de ella). Si se volviera a una versión anterior de la app, mandaría otra vez la variable.
60. **Fechas en la hora de cada país**, escritas como fecha y hora. Las 11:59 p. m. incluyen ese minuto: el cierre es la
    medianoche. La prórroga pasa a ser una fecha y hora límite; `prorrogaHoras` solo queda en la variable. La variable
    conserva su regla anterior (cierre a la medianoche de Bogotá en los cuatro países).
61. **Páginas públicas: siguen estáticas, pero se rehacen cada 20 segundos** con el estado de la base. Cambia la regla «no
    leer Mongo en esas páginas»: la visita nunca espera a la base. Como la primera visita tras un cambio recibe la página
    anterior, `EstadoAlDia` lo detecta y recarga una vez cuando sale la nueva. No se invalida la página al guardar: si la
    base fallara justo después, la página quedaría sin nada que mostrar.
62. **Si la base no responde**, las páginas conservan la última versión buena y los envíos responden que se intente más
    tarde. Al construir la app sin base se usa `CONVOCATORIA_CONFIG`.
63. **El servidor lee el estado real en cada envío**, sin caché. «Pausada» detiene todo, también a quien iba a la mitad.
    «Cerrada» a mano no deja prórroga; el panel avisa cuántas personas tienen el formulario a medias y ofrece programar el
    cierre con prórroga.
64. **Historial dentro del mismo documento**: el cambio y quién lo hizo se guardan en una sola operación, con un número de
    versión que impide que dos personas se pisen. Los cambios automáticos no se guardan: se deducen de las fechas. Los
    intentos sin permiso quedan en `auth_auditoria` (`pais_denegado`).
65. **«Muy pronto» no admite fecha de apertura** (22 dic. 2026). Se podía guardar un país en «Muy pronto» con la apertura
    escrita: no se abría solo y la página perdía la cuenta regresiva, sin ningún aviso. Ahora escribir la apertura pasa el
    país a «Programada», y el servidor rechaza la combinación. Un país que ya quedó guardado así no se abre por su cuenta:
    hay que editarlo.
66. **La nota promedio se pregunta en los cuatro países, con la escala de cada uno** (Fundación, 21 dic. 2026), porque
    puede contar en la selección: Colombia y Panamá del 1 al 5, Ecuador del 1 al 10 y Uruguay del 1 al 12. Es obligatoria.
    La escala se cambia por país en `escalaNotas`. Para compararlas, la selección debe llevarlas a una escala común. No
    cambiarla con un país ya abierto: las notas guardadas no dicen en qué escala se escribieron.

## Personas duplicadas y correos compartidos (rama feature/duplicados-y-correo)

67. **La misma persona con otro tipo de documento** (Fundación, 21 dic. 2026). En Colombia la tarjeta de identidad y la cédula
    llevan el mismo número; en Panamá, la cédula juvenil y la cédula; en Ecuador, las dos cédulas. Los tipos con la misma
    `numeracion` cuentan como un solo documento (`claveDocumento`, con índice único). Pasaportes y permisos no se cruzan:
    para eso está la lista de posibles duplicados. El aviso sale al completar Datos personales, no al final.
68. **«Ya tienes una inscripción» ofrece un enlace para verla**, que llega al correo registrado y vale 30 minutos. La pantalla
    no muestra ese correo, ni una parte. Antes de enviar el formulario, solo se avisa a quien sabe el documento y la fecha de
    nacimiento. La página es de solo lectura y no incluye las respuestas sociodemográficas ni las de perfil. Máximo 3 enlaces
    por hora e inscripción. Quien perdió el acceso a su correo escribe al equipo.
69. **Un borrador por persona, no por correo.** Dos hermanos con el mismo correo compartían avance, y al terminar uno se
    detenían los recordatorios del otro. Ahora se distinguen por el avance del dispositivo y por el nombre, con un máximo de
    6 personas por correo. «No quiero recibir más recordatorios» vale para todo el buzón. Al arrancar, la app quita el
    índice `uno_por_correo`.
70. **Un solo correo por inscripción es una opción por país, apagada** («Países y fechas»). Al encenderla, el formulario rechaza
    un correo que ya esté en cualquier inscripción de la convocatoria; las ya recibidas no cambian. Encendida, el mensaje
    revela que ese correo ya se usó: es el costo de exigirlo.
71. **Posibles duplicados** (`panel/duplicados.ts`): agrupa por documento, nombre con fecha de nacimiento, correo o WhatsApp.
    Solo señala; decide una persona, en Inscritos › Posibles duplicados.

## Revisión de posibles duplicados (rama feature/vista-duplicados)

72. **Solo Administración decide; los demás roles consultan** (Fundación, 21 dic. 2026). Los grupos se arman con todos los países.
    Quien solo ve algunos recibe, de una inscripción ajena, el país, la fecha y qué coincide: el servidor no envía su nombre, sus
    datos, su número ni su id, y tampoco la nota de la decisión, que es texto libre. Un intento sin permiso queda en
    `auth_auditoria` (`duplicado_denegado`).
73. **Decidir no toca las inscripciones.** Cada decisión es un documento nuevo en `insc_duplicados` (quién, cuándo, nota y qué
    se eligió) que no se modifica, y vale la más reciente. «Volver a revisar» también es una decisión. La marca «Repetida» se
    deduce de ahí: `repetidasEntre()` es lo que la selección debe usar para dejarlas por fuera. Si la inscripción que se
    conservaba se borra, la marca deja de valer: nadie queda sin inscripción. La exportación todavía no incluye la marca.
74. **Si entra otra inscripción al grupo, vuelve a «Por revisar»**, y lo decidido sigue valiendo hasta la nueva decisión. En un grupo
    grande se puede marcar más de una persona repetida («Marcar otra persona»). No se guarda una decisión sobre un grupo que
    cambió mientras se revisaba.

## Accesos a la prueba de la fase 2 (rama feature/fase-2-accesos)

75. **Usuario, contraseña y enlace se guardan cifrados** (AES-256-GCM con `ACCESOS_CLAVE`, una variable propia para que cambiar
    `SESSION_SECRET` no los deje ilegibles). Cada texto queda atado a su inscripción. Solo Administración los ve, de una persona
    a la vez, y se registra quién fue antes de mostrarlos. No van en la página, las exportaciones ni los registros. Las copias
    de seguridad los llevan cifrados, sin la clave: hay que guardarla aparte.
76. **El acceso vigente sale de la importación aplicada más reciente** que incluye a la persona. Los accesos se guardan primero y se
    activan con un solo cambio de estado: no hay importaciones a medias, y deshacer devuelve el acceso anterior. Deshacer borra
    las credenciales de ese archivo.
77. **Ante la duda, la fila no entra**: persona repetida, usuario en dos personas, número que no está en la fase 2, «Repetida», dato
    vacío, enlace que no es https o celda que Excel cambió. El archivo se queda en el navegador entre pasos y el servidor lo revisa
    completo otra vez al importar; si algo cambió desde la revisión, no importa nada.
78. **El archivo puede pesar hasta 4 MB**, no los 10 MB del diseño: Vercel no recibe más de 4,5 MB por petición. Una lista de 15.000
    personas pesa cerca de 1 MB.
79. **`sel_participantes` dice quién llegó a cada fase.** Lo escribe la confirmación de la fase 1. El módulo `seleccion` no importa del de
    inscripción: `src/app/_datos/personas.ts` los conecta.

## Fase 1 de la selección (rama feature/fase-1)

80. **Los criterios salen de las preguntas del formulario, y la app empieza sin ninguno** (`fase1/criterios.ts`). De los datos
    sociodemográficos solo se ofrecen los ingresos (decisión 126); tampoco «conocimiento» (el formulario promete que no descarta) ni las preguntas
    que solo ve una parte de la gente. Quien no respondió, o es de un país que no hace la pregunta, no cumple, y el motivo lo dice.
    La nota se lleva a una escala de 0 a 100 con `escalaNotas`. La edad se cuenta al primer día de la fase 1, que se pone en
    «Fases» (decisión 87).
81. **Simular no cambia a nadie de fase.** Guarda el resultado por persona, el resumen y los criterios con que se calculó; de la
    simulación anterior queda solo el resumen. No evalúa las «Repetidas». Si cambian los criterios, entra una inscripción o se decide un
    duplicado, queda desactualizada y hay que repetirla. El número por ciudad es un estimado: no deja a nadie por fuera.
82. **El cambio a mano pide un motivo y no se borra.** Cada uno es un documento nuevo y vale el último; se conserva al simular otra vez.
    El motivo es texto libre y no va a la auditoría.
83. **Confirmar es definitivo** y exige una simulación al día, las inscripciones cerradas en todos los países (también la prórroga) y tener
    los cuatro países a cargo, porque decide sobre todos. Un país pausado, programado o en prórroga cuenta como abierto. Solo queda
    por fuera de esa cuenta uno en «Muy pronto», sin fecha de apertura y sin inscripciones. Primero bloquea la fase y luego escribe
    `sel_participantes`: si se corta, «Terminar de confirmar» la completa sin duplicar. `revision` impide confirmar algo distinto de lo
    que se veía. No envía correos.
84. **Administración y Coordinación arman criterios, simulan y cambian decisiones; Consulta solo mira.** Coordinación ve cifras y personas de
    sus países, pero los criterios son los mismos para todos. Solo Administración ve género y poblaciones en el detalle, y exporta.
85. **Cada color tiene un significado** (Fundación, 22 dic. 2026): verde, cumple o listo; rojo, no cumple, falló o elimina; amarillo
    (`--aviso`), falta algo o hay que revisar; azul, informa; gris, inactivo. El texto siempre lo dice también.

## Fases y formulario desde el panel (rama feature/convocatoria-fases)

86. **Las fases viven en un documento por convocatoria** (`conv_fases`): el cambio y su historial se guardan juntos y `version` evita que dos
    personas se pisen. Sin documento valen `FASES_INICIALES`. Las reglas son funciones puras (`shared/config/fases.ts`): la pantalla avisa
    con las mismas que el servidor vuelve a aplicar con su hora. Las fechas son días en hora de Bogotá, iguales para los cuatro países.
87. **La fase 1 y la 2 siempre existen, activas, con fechas y en ese orden**, porque Selección las usa: la edad se cuenta al primer día de la
    fase 1, y cambiarlo deja vieja la simulación. Las demás son, por ahora, el calendario del equipo: todavía no tienen pantalla.
88. **De una fase que ya empezó solo se amplía el cierre** (Fundación, 21 dic. 2026), nunca se acorta. Si se cruza con las siguientes, se
    pueden correr los mismos días. Las fechas que se cruzan entre fases o con las inscripciones avisan, pero no impiden guardar.
89. **Del formulario se guardan solo los cambios sobre el del código** (`insc_formulario`, un documento por convocatoria). Sin nada publicado,
    cada país recibe exactamente su definición de siempre, y una prueba lo comprueba. El borrador nunca llega al público.
90. **Cada publicación es una versión que no se modifica**, y cada inscripción guarda con cuál se respondió (`formulario`; sin número, la del
    código). Se valida con la que la persona tenía a la vista, así que publicar no le impide terminar. Quien vuelve a un avance guardado ve la
    nueva, conserva lo respondido y completa lo que falte. La ficha, «mi inscripción» y la exportación leen cada respuesta con su versión.
91. **Los ids de preguntas y opciones no cambian ni se reutilizan.** Corregir el texto de una opción conserva su id. La que se quita deja de
    ofrecerse, pero vale para quien ya la eligió y sigue disponible en los criterios de la fase 1.
92. **Hay preguntas que solo cambian de texto y ayuda** (identidad, correo, fecha de nacimiento, acudiente), porque el sistema las usa. La
    ciudad no se edita aquí. No se oculta lo que usa un criterio de la fase 1, ni se elimina o cambia de tipo lo que ya tiene respuestas; se
    revisa otra vez al publicar. Las preguntas nuevas todavía no se pueden usar como criterio.
93. **Lo que se agrega en Datos sociodemográficos es un dato sensible**: no se guarda en el dispositivo y solo lo ve quien tiene ese permiso.
    Las originales sensibles no salen de ese paso y conservan «Prefiero no responder». El texto legal no se edita en el panel: si una pregunta
    nueva pide un dato distinto de los que la política describe, primero hay que revisar la política.
94. **Volver en Vercel a una versión anterior a esta ignora lo publicado en «Formulario»** y no muestra las respuestas a preguntas nuevas,
    aunque quedan guardadas.

## Fase 2 de la selección (rama feature/fase-2)

95. **El usuario y la contraseña de la prueba van solo por correo** (Fundación, 21 dic. 2026). La página de la persona nunca los recibe:
    dice a qué correo salieron, con la dirección en parte, y deja pedirlos otra vez cada 5 minutos, hasta 6 al día. No se pide
    confirmar el correo. La página tampoco muestra el puntaje.
96. **A la página se entra con un enlace firmado que dura 48 horas.** El permiso va después de `#`, así que no llega a los registros del
    servidor ni a la medición. Está atado a la dirección: si Administración la corrige, los enlaces enviados a la anterior dejan de servir.
    Uno vencido solo sirve para pedir otro, que llega al correo registrado.
97. **Los correos salen por tandas, con un registro por persona tomado antes de enviar**: dos envíos a la vez no duplican correos, y si se
    corta se sigue con quienes faltan. Con 10 fallos seguidos se detiene, porque el problema es del servicio. «Enviado» quiere decir que
    Amazon SES lo recibió, no que llegó al buzón.
98. **Sin los textos de las dos preguntas no salen correos ni se reciben respuestas** (`PREGUNTAS` en `fase2/config.ts`, hoy en `null`): el
    correo invita a responderlas. Van con su versión en «vos» y se guardan junto a cada respuesta, tal como la persona las vio.
99. **Los tres archivos usan la misma mecánica** (`seleccion/cargas.ts`): se revisan completos, se activan con un solo cambio de estado y se
    deshace el último. Un resultado se reconoce por número de inscripción, documento o usuario de la prueba; si sirve para dos personas, no
    entra. Un puntaje en otra escala se lleva a 0 a 100. Una valoración solo entra si dice claramente sí o no y la persona ya respondió.
100. **El archivo para analizar las respuestas va sin datos personales**, solo con el número de inscripción. Los que se agreguen se eligen
    al descargar y quedan en la auditoría. Las respuestas son texto libre: alguien pudo escribir ahí su nombre o su teléfono.
101. **Las dos preguntas no llevan nota: «Cumple», «No cumple» o «Sin revisar».** Lo revisado a mano se conserva al subir un archivo, salvo que
    se elija cambiarlo.
102. **Pasa quien hizo la prueba, respondió, llega al mínimo de su ciudad y cumple.** «Deben cumplir» se puede apagar. No se confirma con
    respuestas sin revisar de personas que cumplen lo demás, para que nadie quede por fuera porque faltó leerla. El estimado por ciudad no deja a
    nadie por fuera.
103. **Confirmar la fase 2 es definitivo**: exige el plazo terminado, una simulación al día y los cuatro países a cargo. Bloquea puntajes,
    valoraciones, decisiones y respuestas, aunque después se amplíe la fecha. Un dato que entra mientras se confirma impide confirmar. No envía
    correos.
104. **Administración mueve archivos, envía correos y ve credenciales. Coordinación revisa respuestas, define la regla, simula y decide sobre
    personas de sus países.** Consulta solo mira.

## Inicio, Estadísticas y ficha de cada persona (rama feature/inicio-ficha)

105. **«Inicio» muestra una sola fase actual**: la primera sin terminar que ya empezó. La 1 y la 2 terminan al confirmarlas; las demás, por
    fecha. Las cifras cuentan igual que las pantallas de cada fase y solo los países de quien mira. Lo que todavía no se sabe dice «Por definir».
106. **«Por hacer» solo propone lo que esa persona puede hacer ahora.** Confirmar una fase no aparece si hay países abiertos, si falta simular o
    si no tiene los cuatro países. Rojo: algo falló o quedó a medias. Amarillo: falta hacerlo. Azul: conviene saberlo.
107. **Las gráficas pasaron a `/admin/estadisticas`**, sin otros cambios de cálculo que un decimal en los porcentajes y «Sede y otra ciudad» por
    sede. «Inicio» no se actualiza sola: revisa a todas las personas y sería pesado cada 30 segundos.
108. **Administración puede corregir los datos de identidad y contacto de una inscripción** (Fundación, 21 dic. 2026); es la excepción a que una
    inscripción enviada no se modifica. Las respuestas del formulario no se tocan. Se valida con el formulario con el que se respondió, solo lo
    que cambia. El valor anterior queda en la inscripción (`cambios`), con quién y cuándo, y solo lo ve Administración; la auditoría dice qué campos
    cambiaron, sin los datos. Si dos personas editan a la vez, la segunda recibe un aviso y no pisa nada (`edicion`).
109. **Corregir un correo no reenvía nada.** Desde «Correos» se envía otra vez cada mensaje a la dirección que hoy tiene la ficha. Lo que estaba
    pendiente sale a la dirección nueva.
110. **Comentan Administración, Coordinación y Consulta, en sus países** (Fundación, 22 dic. 2026). Un comentario no se edita ni se borra, no sale en
    ninguna exportación y lo ve todo el equipo del país. Se guardan en `ficha_comentarios`.
111. **La ficha no dice si alguien pasa hasta que la fase se confirma**: antes todavía puede cambiar. Entrevista y Contrato muestran sus fechas
    mientras no tengan pantalla propia.

## Correos por fase (rama feature/correos)

112. **Los destinatarios salen de lo decidido en la fase; nadie se elige a mano.** Cuatro grupos por fase: pasan, acudientes de menores que pasan,
    no pasan y recordatorio. Quien queda por fuera se muestra con su motivo. Una inscripción repetida no recibe el correo dos veces.
113. **Al acudiente se le escribe solo si la persona es menor de edad el día del envío y pasó.** Si usa el mismo correo que la persona, no se le
    escribe. Nunca recibe el usuario, la contraseña ni el enlace a la página de la persona.
114. **Los textos se editan en el panel** (`cor_correos`); los iniciales son genéricos y de «tú» en los cuatro países (Fundación, 22 dic. 2026). El
    asunto no puede llevar el usuario ni la contraseña, y el correo de accesos no se guarda sin ellos en el mensaje. Todo valor se escapa.
115. **No se envía sin una prueba de ese mismo texto y sin escribir cuántas personas lo reciben.** El servidor vuelve a calcular la lista: si cambió,
    no envía. Un envío en curso conserva el texto que se probó aunque se edite la plantilla.
116. **El envío avanza mientras su página está abierta**, en tandas de hasta 250. Si se cierra, se detiene; tras 10 minutos aparece «Pausado» y se
    reanuda con quienes faltan. Con 10 fallos seguidos se detiene solo. Un proceso en segundo plano exigiría otra pieza de infraestructura.
117. **Cada persona recibe cada correo una vez**, con un registro único por correo y persona tomado antes de enviar (`cor_mensajes`, sin la dirección
    ni el texto). Si el servidor se apaga justo entre enviar y anotar, esa persona queda pendiente y podría recibirlo otra vez. Los recordatorios
    salen máximo dos veces, con tres días entre ellos.
118. **«Pasan» de la fase 1 es el correo con los accesos** y usa el registro de «Accesos»; el recordatorio de inscripciones sin terminar usa el de
    «Incompletas». Enviar desde un lado cuenta en el otro.
119. **Se dice «No salieron», no «Rebotados»**: la app sabe si Amazon SES aceptó el correo, no si llegó al buzón. Una dirección inválida no se
    reintenta hasta corregirla, y al corregirla cambia también en la inscripción, con historial.
120. **Las fases 3 a 5 ya tienen plantillas, pero no se pueden enviar** hasta que exista la pantalla que decide quién pasa.

## Ciudades y criterios de la fase 1 (rama feature/ciudades)

121. **Las ciudades se manejan en el panel** (`insc_ciudades`, un documento por convocatoria con su historial). Sin documento valen las del
    código y cada país recibe exactamente su definición de siempre. `version` evita que dos personas se pisen. Solo Administración.
122. **Una ciudad que se quita del formulario sigue valiendo para quien ya la había elegido**, también a medias: la ve en su lista y puede
    enviar. Las inscripciones no cambian nunca por un cambio en «Ciudades». Las ciudades no van por versión del formulario.
123. **Solo se elimina una ciudad sin inscripciones ni formularios sin terminar**; las demás se desactivan. Un país conserva al menos una activa.
    La misma ciudad no puede estar dos veces en un país: no se sabría a qué sede va la persona.
124. **Las landings de Colombia, Ecuador y Panamá nombran las ciudades del panel solo si cambiaron**; si no, conservan su texto. La de Uruguay
    2027 no nombra las sedes en sus requisitos.
125. **El puntaje de la fase 1 es opcional y no lleva puntos adicionales** (Fundación, 24 dic. 2026). La nota, las horas y otras respuestas pueden
    sumar puntos, con un mínimo para pasar; sin ellos pasa quien cumple todo. Los puntos adicionales (género, poblaciones) se suman solo en la
    selección final, después de la entrevista.
126. **Los ingresos sirven como criterio, por rangos** (Fundación, 24 dic. 2026). No hay ninguno marcado de antemano. Panamá pregunta en dólares y
    los demás en salarios mínimos: se eligen aparte, y la pantalla avisa si a un país le falta el suyo o si «Prefiero no responder» deja a
    alguien por fuera. Es un dato sensible: quien no puede verlo lee «No cumple un criterio con datos reservados», no lo ve en el detalle ni
    puede filtrar por él; por eso no suma puntos: el total lo revelaría. El formulario dice que ese dato ayuda «a asignar mejor el programa»: su uso para excluir está por revisar en lo legal.
127. **Entre 901 y 1300 px el menú empieza contraído y se abre encima del contenido**, y las tablas parten el texto de sus celdas. Lo que la
    persona eligió para el menú en pantallas grandes no cambia.

## Segundo paso al entrar (rama feature/segundo-paso)

128. **Después de la contraseña se puede pedir un código de una app de autenticación** (TOTP, RFC 6238), no por correo ni SMS: no depende de que
    llegue nada y no cuesta. Cada persona lo activa en «Mi cuenta»; nadie queda por fuera al publicar. Administración puede pedirlo a todos,
    después de activar el suyo, y quien falta lo activa antes de seguir.
129. **La contraseña correcta no abre la sesión si falta el código**: deja un pase firmado de 5 minutos que solo sirve para escribirlo. Lo mismo
    con el enlace de «Olvidé mi contraseña». Un código vale una vez, y son 5 intentos cada 15 minutos por persona, contados antes de comprobar.
130. **Diez códigos de recuperación de un solo uso**, que se ven una vez y se guardan solo como huella. Sin celular ni códigos, Administración lo
    quita, con registro; si nadie de Administración puede entrar, `npm run admin:quitar-segundo`.
131. **La clave de la app se guarda cifrada con una llave que sale de `SESSION_SECRET`**, en `auth_segundo`, aparte de los usuarios. Si se cambia
    `SESSION_SECRET`, la app deja de servir y se entra con un código de recuperación. `uqr` (MIT, sin dependencias) dibuja el código QR en el
    servidor: la clave no pasa por ningún servicio externo.

## Copias automáticas en Google Drive (rama feature/copias-drive)

132. **Las copias automáticas pueden ir a una unidad compartida de Google Drive** (Fundación, 21 dic. 2026) con una cuenta de servicio que solo ve su
    carpeta. S3 sigue disponible. La cuenta puede mandar copias a la papelera, porque Drive no las vence solo: si alguien robara esa clave, no
    podría leer las copias (van cifradas) y lo borrado se recupera durante 30 días.
133. **Se comprueba lo que quedó en Drive** (huella MD5) antes de dar la copia por buena. Si hay 5 % menos inscripciones que antes no se retira
    ninguna. Se usa la API por HTTP: la librería de Google es muy grande para cuatro llamadas.

## Prueba de carga (rama feature/prueba-carga)

134. **Una consulta sobre un índice parcial con `$type` repite el `$type`**, o Mongo no usa el índice y recorre la colección. Afectaba la búsqueda
    por envío repetido y por documento. No cambia ningún índice. Resultados y límites en `docs/operacion/prueba-de-carga.md`.

## Entrevistas (rama feature/entrevistas-hojas)

135. **Las entrevistas funcionan como las hojas de cálculo de siempre.** Una jornada es un día en la mañana (egresados) o en la tarde (colegio),
     de una o varias ciudades, con hasta cuatro paneles de once turnos de cuatro personas. Cada puesto (Capitán, Jurado 1, Jurado 2, Soporte)
     tiene su tabla. La disponibilidad para clases la anota el Capitán en la entrevista: ya no se pregunta en la fase 2.
136. **La agenda es un solo documento con `revision`** (`ent_agenda`): cada cambio lo reemplaza completo y solo si nadie lo cambió antes. Las notas
     van aparte (`ent_notas`), un documento por persona y puesto. La propuesta se calcula otra vez al guardar y debe ser idéntica a la que se vio.
137. **Cada casilla se guarda sola y nunca pisa otra.** El equipo del jurado envía el valor que estaba viendo; si la casilla ya decía otra cosa, lo
     que llegó queda «por revisar» junto a lo que había. Cada cambio lleva un `id` puesto en el equipo: si llega dos veces se guarda una. El
     historial de cada casilla no se borra.
138. **Ninguna nota se descarta en silencio.** Sin conexión queda en el equipo, una clave por cambio, hasta que el servidor confirme que la tiene. Si
     cuando llega el jurado ya no está en ese puesto, la persona salió del panel o la jornada está cerrada, la decide el equipo organizador.
139. **Puntaje = (Capitán + Jurado 1 + Jurado 2) / 45 × 100.** El Soporte marca la asistencia y no suma; si un jurado no da señales durante cinco
     minutos puede cubrirlo, y ahí sí. Sobre 9 da el promedio de 1 a 5 que usa la selección final. Solo hay puntaje con las nueve notas.
140. **La hoja de papel siempre cabe en una carta horizontal.** El alto de las filas se reparte según cuántas personas hay (`hoja.ts`); la vista para
     imprimir y el PDF usan las mismas medidas. Lleva una versión que sube con cada cambio visible: si alguien imprimió una anterior, se le avisa.
     El PDF se escribe sin librerías (`shared/pdf`), con las letras que trae todo lector.
141. **El correo y el celular de las personas solo los ve el Soporte del panel**, en pantalla y en papel. Nadie ve las notas de otro puesto. El Excel
     con las hojas de siempre (con fórmulas, sirve de plan de emergencia) es solo de Administración y queda en el registro de exportaciones.
142. **La cita va en el correo** (`f3-rec`, campo `{cita}`), cinco minutos antes del turno y con la hora del país si es distinta a la de Colombia; el
     botón abre la videollamada de su panel. Si cambian la hora o el enlace, a esa persona le vuelve a tocar el correo aunque ya tenga dos. Crear o
     mover jornadas no envía nada. Un turno empezado o con notas no se mueve.

## Selección final (rama feature/seleccion-final)

143. **Una fórmula general que cada ciudad hereda o cambia** (Fundación, 24 dic. 2026): porcentajes, criterios, puntos y reglas. Empieza en nota
     académica 10 %, prueba 40 % y entrevista 50 %, con mujer +5. Emprendimiento, discapacidad y grupo étnico existen apagados y sin puntos
     hasta que se definan. Los porcentajes suman 100 o no se guardan.
144. **La entrevista vale el promedio de los tres jurados principales por 20**, lo mismo que la suma de sus nueve notas sobre 45 llevada a 100.
     El Soporte no cuenta. Si falta una nota, hay una por revisar o tiene notas y figura ausente, detiene la confirmación de su ciudad;
     quien faltó o no tuvo turno no participa. Si se reprogramó, vale su última fecha.
145. **El resultado no se guarda hasta confirmar**: se calcula cada vez, igual sin importar el orden de los datos. Primero los cambios a mano, luego
     por puntaje, y al final se reemplazan los últimos cupos para cumplir los mínimos sin romper otro. Una persona cuenta en más de un mínimo.
146. **Lo que la fórmula no resuelve lo decide una persona, con motivo**: un empate exacto en los últimos cupos y un mínimo imposible (seguir por
     puntaje o dejar cupos libres). Si después cambia quiénes empatan o cuánto falta, se decide otra vez.
147. **Cada ciudad se confirma y se bloquea aparte**, con su fórmula, sus cupos y una copia del puntaje de cada persona (`fin_resultados`). El servidor
     compara con lo que la persona vio y, si algo cambió, no confirma. Solo Administración y Dirección reabren, y nunca después de que salga un correo.
148. **Quien no ve datos sensibles no ve el desglose, los puntos adicionales ni qué mínimo de género se cumplió**, y tampoco el total si la fórmula
     usa ingresos o población: la resta lo revelaría. El género no esconde el total, porque los mínimos ya se muestran.
149. **Los correos del resultado salen solo de ciudades confirmadas**: `f4-si` y `f4-acu` a quien tiene cupo, `f3-no` a quien no llegó a la nota mínima.
     A la lista de espera no se le escribe; `f4-no` queda para cuando la ciudad cierre. `f3-si` y `f3-acu` no se usan: no hay un paso intermedio.

## Correo a los acudientes en la fase 1 (rama feature/acudientes-despues)

160. **`f1-acu` espera a `f1-si`, persona por persona.** Ese correo le dice a la familia que las instrucciones ya llegaron al correo de la persona,
     así que solo sale para quienes ya recibieron su usuario y contraseña. Los demás se ven en «Quedan por fuera» y se les escribe en otro envío.

## Contratos y lista de espera (rama feature/contratos-seguimiento)

Del 150 al 159 eran de una versión que no se publicó.

161. **Se firma en ZapSign y el panel solo lee** (Fundación, 29 dic. 2026). Cada persona llena una plantilla que cambia por país, edad y, a veces,
     ciudad. El panel no crea, cambia ni borra documentos. Los estados se leen por consulta; no se usan avisos automáticos de ZapSign.
162. **Un contrato se reconoce por el número de documento que escribió el participante**, y su nombre debe compartir al menos una palabra. Lo que no
     coincide no cambia ningún estado: aparece en «documentos sin reconocer» y una persona lo une. El nombre solo sirve de sugerencia.
163. **Un mayor de edad firma solo; un menor, con su acudiente.** Un menor nunca queda «Firmado» con una sola firma, aunque ZapSign lo dé por firmado. La
     edad es la del día en que llenó el contrato, y quién es el acudiente lo dice el contrato, no la inscripción.
164. **Un cupo nunca pasa solo.** Una persona lo decide, el servidor vuelve a calcular quién sigue (más puntaje, manteniendo los mínimos) y se puede devolver
     mientras quien lo recibió no haya empezado su contrato. Se vence con la fecha final de la fase, pero sigue siendo de quien lo tenía.
165. **Con una lectura vieja no se decide.** Después de 30 minutos no se pasa un cupo ni se envía un recordatorio. Justo antes de hacerlo se vuelve a
     leer el contrato de esa persona y se buscan los que alguien haya empezado después de la última lectura.
166. **Quien ya firmó no recibe recordatorios.** Los de contratos se repiten, con 24 horas entre uno y otro, hasta el último día de la fase. El del
     acudiente va al correo del contrato, con su enlace para firmar, que se pide en ese momento y no se guarda.
167. **A la lista de espera se le escribe (`f4-no`) cuando todos en su ciudad firmaron.** Con un contrato empezado o un cupo movido, la ciudad ya no se reabre.
168. **WhatsApp se abre con el mensaje escrito y la persona lo envía.** Queda anotado como comentario en la ficha que se abrió, no que se envió. Consulta ve el
     celular del participante, pero no correos ni datos de contacto del acudiente.

## Mover cupos sin conexión a ZapSign (rama feature/cupos-sin-zapsign)

169. **Sin conexión, el panel no sabe quién firmó y no lo supone.** Pasar o devolver un cupo pide confirmar que se revisó en ZapSign y escribir el motivo
     (queda en el recorrido del contrato o en el seguimiento; en la auditoría, solo que se hizo a mano). En vez de «Sin empezar» se lee «Sin datos». Nadie
     queda «Se venció» sin una lectura de ZapSign hecha después del final del plazo. Con conexión todo sigue igual que en 164 y 165.
170. **Sin conexión, una ciudad no se reabre si ya se le escribió a alguien por WhatsApp desde el panel**: el mensaje lleva el enlace del contrato y pudo firmar.
     Un enlace copiado y enviado por fuera no se puede detectar.
