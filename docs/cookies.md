# Inventario de cookies y almacenamiento del navegador

Fuente única en el código: `src/shared/medicion/cookies.ts` (`INVENTARIO`). De ahí salen las tablas «Ver cookies» del
panel de preferencias y el anexo de cookies de `/privacidad`. En el aviso la categoría se llama «Necesarias»; en el anexo,
«Esenciales». Si cambia una fila (nombre, dueño, tipo o duración), cambia `VERSION_AVISO` y se vuelve a preguntar a todos.

## Cómo se midió (11 de diciembre de 2026)

- Build de producción local (`capturas/servir.sh`, :3200) con el contenedor real `GTM-M3WG2Q97` (GA4 `G-WLP1YGG8Z5` y
  píxel de Meta), Mongo en memoria y las claves de prueba de Turnstile. No se envió ninguna inscripción.
- Chrome sin interfaz, perfil limpio por estado. En cada estado se visitaron `/uruguay`, `/inscripcion/uruguay` y
  `/privacidad`, y se leyeron todas las cookies del navegador (`Storage.getCookies`, cualquier dominio), el
  `localStorage`, el `sessionStorage` y los hosts a los que se pidió algo.
- Estados: sin elección, «Solo necesarias», «Aceptar todas» y revocar (aceptar todas y luego «Solo necesarias»).
- Turnstile: con la clave de prueba en local (dio token) y con la clave real en producción (`/privacidad`, sin enviar nada,
  con los POST a `/api/` bloqueados).

## Resultado por estado

| Estado | Cookies | localStorage | sessionStorage | Peticiones a terceros |
|---|---|---|---|---|
| Sin elección | ninguna | — | `convocatoria:seguimiento` | googletagmanager.com (carga el contenedor; sin cookies) |
| Solo necesarias | **ninguna** | `jc_consentimiento_v2` | `convocatoria:seguimiento` | googletagmanager.com. Ninguna a google-analytics.com ni facebook |
| Aceptar todas | `_ga`, `_ga_WLP1YGG8Z5` (400 días), `_fbp` (90 días) | `jc_consentimiento_v2`, `lastExternalReferrer`, `lastExternalReferrerTime` | `convocatoria:seguimiento` | googletagmanager.com, google-analytics.com, connect.facebook.net |
| Revocar | **ninguna** (se borran al instante) | `jc_consentimiento_v2` (las claves de Meta también se borran) | `convocatoria:seguimiento` | ninguna nueva |

«Solo necesarias» no crea ninguna cookie de Google ni de Meta: verificado.

## Inventario

| Nombre | Tipo | Dominio | Dueño | Para qué | Duración real | Categoría |
|---|---|---|---|---|---|---|
| `convocatoria:avance:<país>` | localStorage | el sitio | Fundación ROFÉ | Avance del formulario (respuestas y paso, sin género, poblaciones ni ingresos) | 7 días desde el último guardado, o hasta enviar | Necesarias |
| `convocatoria:avance-activo:<país>` | sessionStorage | el sitio | Fundación ROFÉ | Saber que el avance es de esta pestaña (al recargar se retoma sin preguntar) | Hasta cerrar la pestaña | Necesarias |
| `convocatoria:retorno` | localStorage | el sitio | Fundación ROFÉ | Volver desde `/privacidad` al mismo paso de la inscripción | 7 días, o hasta enviar | Necesarias |
| `convocatoria:seguimiento` | sessionStorage | el sitio | Fundación ROFÉ | Identificador de visita para contar llegadas a cada paso, sin saber quién es | Hasta cerrar la pestaña | Necesarias |
| `jc_consentimiento_v2` | localStorage | el sitio | Fundación ROFÉ | Elección de cookies `{a, p, t, v}` | 6 meses (se vuelve a preguntar si cambia la versión) | Necesarias |
| Cloudflare Turnstile | servicio externo | challenges.cloudflare.com | Cloudflare | Verificar que el envío no lo hace un robot | Solo durante la verificación. No dejó cookies ni almacenamiento en ningún dominio | Necesarias |
| `__Host-jc_sesion` | cookie (HttpOnly, Secure, SameSite=Lax) | el sitio | Fundación ROFÉ | Sesión del panel (solo el equipo). En desarrollo se llama `jc_sesion` | 12 horas | Necesarias |
| `_ga` | cookie | dominio más alto (`.tocaunavida.org`) | Google (GA4) | Distinguir visitas de forma seudónima | GA4 pide 2 años; Chrome y Edge la guardan 400 días (13 meses). Safari la limita a 7 días | Analítica |
| `_ga_<id>` (`_ga_WLP1YGG8Z5`) | cookie | dominio más alto | Google (GA4) | Estado de la visita | Igual que `_ga` | Analítica |
| `_fbp` | cookie | dominio más alto | Meta | Identificar el navegador para medir anuncios | 90 días | Publicidad |
| `_fbc` | cookie | dominio más alto | Meta | Anuncio de origen | 90 días. Solo aparece si se llega con `fbclid` en la URL (no se vio en el escaneo) | Publicidad |
| `lastExternalReferrer`, `lastExternalReferrerTime` | localStorage | el sitio | Meta | Sitio de origen, para atribuir la visita | Sin vencimiento propio; las borramos al quitar Publicidad | Publicidad |
| `fr` | cookie de terceros | facebook.com | Meta | Medir y mostrar anuncios | 90 días. No se vio en el escaneo (Chrome bloquea cookies de terceros); no podemos borrarla desde el sitio | Publicidad |

## Al quitar una categoría

`aplicarConsentimiento` (`src/shared/medicion/consentimiento.ts`):

- Analítica: Consent Mode `analytics_storage=denied`, `ga-disable-G-<id>=true` y se borran `_ga`, `_ga_<id>`, `_gid` y `_gat*`
  probando todas las variantes de dominio (sin dominio, el host y cada dominio padre, con y sin punto).
- Publicidad: `ad_storage`, `ad_user_data` y `ad_personalization` en `denied`, `fbq('consent','revoke')`, se borran `_fbp` y
  `_fbc` y las claves locales de Meta. La Conversions API ya solo se llama con Publicidad aceptada.
- No hizo falta cambiar el contenedor de GTM: las etiquetas de GA4 y Meta ya exigen `analytics_storage` y `ad_storage`.

## Para repetir el escaneo

Scripts de apoyo (no versionados) con Chrome por CDP, con el patrón de `capturas/e2e.mjs`: abrir un perfil limpio por
estado, pulsar los botones del aviso, recorrer las tres páginas y volcar `Storage.getCookies`, `localStorage` y
`sessionStorage`. Nunca enviar inscripciones; para activar Meta en el servidor, usar `META_TEST_EVENT_CODE`.
