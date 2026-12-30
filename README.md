# Convocatoria Jóvenes creaTIvos 2027

App de inscripción de la Fundación ROFÉ: landings por país, formulario de inscripción por pasos y panel de
administración. Next.js 16 (App Router) + React 19 + TypeScript + MongoDB Atlas, desplegada en Vercel.

| Ruta | Qué es | Render |
|---|---|---|
| `/` | Selector de país | estática, indexable |
| `/colombia`, `/panama`, `/ecuador`, `/uruguay` | Landings por país | estáticas, indexables |
| `/inscripcion/<país>` | Formulario por pasos | estático, `noindex` |
| `/admin/login` | Ingreso al panel | estático, `noindex` |
| `/admin` · `/admin/estadisticas` · `/admin/inscritos` · `/admin/usuarios` | Panel (inicio, gráficas, lista y ficha, usuarios) | dinámico, con sesión |
| `/admin/seleccion/entrevistas` · `/<n>` · `/<n>/hojas` | Jornadas de entrevistas, una jornada y sus hojas para imprimir | dinámico, con sesión |
| `/admin/seleccion/final` | Fórmula por ciudad, cupos y mínimos, y resultado de la selección final | dinámico, con sesión |
| `/admin/seleccion/contratos` | Seguimiento de los contratos de ZapSign y lista de espera por ciudad | dinámico, con sesión |
| `/admin/jurado` · `/<n>` · `/<n>/hoja` | Jornadas de cada jurado, su tabla de puntuación y su hoja de papel | dinámico, con sesión |
| `/api/inscripciones` · `/api/inscripciones/plazo` | Recibe inscripciones · dice si todavía se puede enviar | función |
| `/api/salud` · `/api/salud/respaldo` | Para el monitor externo: ¿recibe inscripciones?, ¿hay copia reciente? | función |
| `/api/cron/respaldo` | Copia de seguridad (tarea programada) | función, con `CRON_SECRET` |
| `/api/auth/*`, `/api/admin/*` | Sesión, exportación y usuarios | función |

## Desarrollo local

```bash
npm install
npm run dev:local     # MongoDB en memoria (.local-db/) + Uruguay abierto → http://localhost:3000
```

Con `dev:local` corriendo, en otra terminal:

```bash
npm run semilla:demo          # 3000 inscripciones FALSAS para ver el panel (--borrar las quita)
```

Para crear tu usuario del panel en la base local (PowerShell):

```powershell
$env:MONGODB_URI="mongodb://127.0.0.1:27117/"; $env:MONGODB_DB="convocatoria_local"; npm run admin:crear
```

> No corras `npm run build` con `dev:local` encendido: el build reescribe `.next` y deja roto al servidor de
> desarrollo (se arregla reiniciándolo).

Comprobaciones (una fase está terminada cuando pasan las cuatro):

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

## Variables de entorno

Se validan en `src/shared/config/env.ts`. En Vercel van en *Settings → Environment Variables* (Production y Preview).

| Variable | Obligatoria | Para qué |
|---|---|---|
| `MONGODB_URI` | sí | Cadena de conexión de Atlas (`mongodb+srv://…`). |
| `MONGODB_DB` | no (`convocatoria_jc`) | Nombre de la base. Usa una distinta para Preview. |
| `SESSION_SECRET` | sí | Firma de la sesión del panel. **Mínimo 32 caracteres** aleatorios. Cambiarlo cierra todas las sesiones. |
| `IP_HASH_SALT` | sí en producción | Sal para guardar la IP solo como hash. Aleatoria, y no la cambies después de abrir. |
| `TURNSTILE_SECRET_KEY` | sí en producción | Clave secreta de Cloudflare Turnstile. Sin ella, en producción **ninguna inscripción entra** (falla cerrado). |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | sí en producción | Clave pública de Turnstile. Se incrusta **en el build**: si la cambias, vuelve a desplegar. |
| `APP_URL` | recomendada | URL pública (p. ej. `https://convocatoria.tocaunavida.org`). Metadatos, sitemap y robots. |
| `CONVOCATORIA_CONFIG` | no | Estado por país en JSON. Valor de producción: `{"uy":{"estado":"abierta"}}`. Ver abajo. |
| `CONVOCATORIA_ID` | no (`jc-2027`) | Identificador de la cohorte. |
| `RATE_LIMIT_INSCRIPCION` | no (60) | Envíos por IP cada 15 min (los colegios comparten IP). |
| `RATE_LIMIT_LOGIN` | no (10) | Intentos fallidos de login por IP y por usuario cada 15 min. |
| `MONGODB_MAX_POOL` | no (10) | Conexiones por instancia de función. |
| `ALERTAS_CORREO` | recomendada | Correos que reciben las alertas técnicas, separados por comas. Ver `docs/operacion/alertas.md`. |
| `CRON_SECRET` | para las copias | Secreto de las tareas programadas (mínimo 16 caracteres). |
| `RESPALDO_S3_REGION`, `RESPALDO_S3_BUCKET`, `RESPALDO_S3_ACCESS_KEY_ID`, `RESPALDO_S3_SECRET_ACCESS_KEY` | para las copias | Destino de las copias. Ver `docs/operacion/copias-de-seguridad.md`. |
| `RESPALDO_CLAVE_PUBLICA` | para las copias | Clave pública de cifrado. La privada nunca va en Vercel. |
| `NEXT_PUBLIC_PRIVACY_URL` | no | Enlace a la política de privacidad en el pie de las landings. |

Genera secretos así (cada uno distinto):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### Abrir y cerrar la convocatoria

**Lo normal es cambiarlo en el panel, en Convocatoria › Países y fechas**, sin volver a publicar: el público lo ve en menos de
un minuto. Lo guardado ahí manda. La variable solo vale para un país que nunca se haya guardado desde el panel.

`CONVOCATORIA_CONFIG` define, por país, `estado` (`proxima`, `abierta`, `cerrada`, `mantenimiento`) y, opcionales,
`cierra` (AAAA-MM-DD), `prorrogaHoras` (0 a 72), `etapa` (`inscripciones` o `preinscripciones`) y `acciones` (destino de los botones).

Valor de producción (desde el 18 de diciembre de 2026):

```json
{"uy":{"estado":"abierta"}}
```

Un país sin entrada queda en `proxima`: hoy Colombia, Ecuador y Panamá muestran «muy pronto» y la cuenta regresiva a
la apertura del 15 de enero (`APERTURA_INSCRIPCIONES` en `src/modules/convocatoria/content/contenido.ts`). Uruguay usa
«preinscripciones» por defecto y sus botones van a `/inscripcion/uruguay`, así que no necesita `etapa` ni `acciones`.

**Cierre con prórroga.** `cierra` es el último día para inscribirse: cierra a la medianoche de Bogotá en los cuatro
países (en Uruguay son las 2:00 a. m.). Con `prorrogaHoras`, quien ya había empezado su formulario puede enviarlo unas
horas más; los demás ven «cerradas». Para cerrar el 15 de febrero y recibir hasta las 6:00 a. m. del 16 (la hora está por
confirmar con la Fundación):

```json
{"uy":{"estado":"abierta","cierra":"2027-02-15","prorrogaHoras":6}}
```

- Deja `estado` en `abierta`: poner `cerrada` a mano cierra de inmediato, sin prórroga.
- Las landings siguen diciendo «Abiertas» hasta volver a desplegar, pero el formulario pregunta el plazo al abrirse.
- No arranques la selección hasta que termine la prórroga.

> **No pongas `cierra` en Uruguay hasta tener confirmada la fecha.** Las landings ya no muestran fechas de cierre, pero la API sí la respeta: pasado
> ese día rechaza las inscripciones aunque `estado` diga `abierta`.
>
> **Poner un país en `abierta` activa su formulario de inmediato.** Los cuatro formularios tienen
> `habilitado: true` (`src/modules/inscripcion/paises/*.ts`): no hay otro paso antes de recibir inscripciones reales.
> Confirma sus datos antes de abrirlo. Las ciudades se cambian en el panel, en «Ciudades», sin volver a publicar.

- **Cambiar la variable en Vercel no tiene efecto hasta volver a desplegar** (*Redeploy*), tampoco en la API: cada
  despliegue conserva los valores con los que se creó. Después del despliegue nuevo:
  - **La API la revisa en cada envío** (incluida la fecha de `cierra`): un país cerrado rechaza inscripciones aunque
    alguien tenga la página vieja abierta o en caché.
  - **Las landings y el formulario son estáticos**: el botón «Postular» y el aviso «Inscripciones muy pronto» se
    arman en el build con el valor nuevo.
- `habilitado: false` en `src/modules/inscripcion/paises/<país>.ts` deja el formulario en «muy pronto» aunque la
  variable lo abra (es un cambio de código y requiere despliegue).
- La variable no tiene secretos: en Vercel conviene que sea de tipo **Config** (legible), no **Secret**, para poder
  ver su valor antes de cambiarlo. Una Secret no se convierte: se borra y se crea de nuevo como Config.

## Publicar en Vercel (primera vez)

1. **MongoDB Atlas**
   - Crea un cluster en la **misma región que las funciones de Vercel**. Lo más simple: Atlas en AWS `us-east-1`
     (N. Virginia) y Vercel en su región por defecto (`iad1`, Washington). Si prefieres Sudamérica, usa Atlas en
     `sa-east-1` (São Paulo) y fija la región de Vercel en `gru1` (*Settings → Functions → Region*).
   - Tamaño: **M10 o superior durante la apertura**. M0/Flex sirve para previews y pruebas, no para la apertura.
   - *Database Access*: un usuario solo con `readWrite` sobre la base de la app.
   - *Network Access*: Vercel no tiene IPs fijas en los planes comunes; permite `0.0.0.0/0` (la contraseña larga del
     usuario es la protección) o usa la integración de Vercel con Atlas.
   - Crea también una base aparte para Preview y pruebas de carga (otro `MONGODB_DB` u otro cluster).
2. **Cloudflare Turnstile**: crea un *widget* para el dominio (y `localhost` si quieres probar) y copia las dos claves.
3. **Repositorio**: sube este proyecto a GitHub (privado) e impórtalo en Vercel (*Add New → Project*). Framework:
   Next.js, sin cambiar comandos.
4. **Variables**: carga las de la tabla anterior en Production (y Preview con su base de pruebas).
5. **Primer despliegue** y revisa que el build termine con las landings y el formulario como estáticos (`○`/`●`).
6. **Primer administrador**: desde tu equipo, apuntando a Atlas (no se guarda nada en el repositorio):
   ```powershell
   $env:MONGODB_URI="<uri de atlas>"; $env:MONGODB_DB="convocatoria_jc"; npm run admin:crear
   ```
   Si nadie de Administración puede entrar por el segundo paso (sin celular ni códigos): `npm run admin:quitar-segundo`.
   Luego entra a `/admin/login` y crea al resto del equipo desde **Usuarios** (cada uno recibe una contraseña
   temporal que se muestra una sola vez).
7. **Dominio propio**: en Vercel *Settings → Domains* agrega `convocatoria.tocaunavida.org`; en el DNS de
   `tocaunavida.org` crea el registro `CNAME convocatoria → cname.vercel-dns.com` (o el que indique Vercel).
   Actualiza `APP_URL` y vuelve a desplegar.
8. **Antes de abrir**: reemplaza los textos legales marcados `[PROVISIONAL]` (`src/modules/inscripcion/config/legal.ts`),
   haz una inscripción real de prueba y bórrala desde Atlas, y revisa el checklist de abajo.

### Checklist de apertura

- [ ] Atlas M10+ en la misma región que Vercel; usuario de base solo con `readWrite`.
- [ ] `SESSION_SECRET`, `IP_HASH_SALT`, `TURNSTILE_SECRET_KEY` y `NEXT_PUBLIC_TURNSTILE_SITE_KEY` cargadas en Production.
- [ ] `CONVOCATORIA_CONFIG` con el país en `abierta` (sin `cierra` en Uruguay); *Redeploy* hecho.
- [ ] Textos legales definitivos (sin `[PROVISIONAL]`).
- [ ] Inscripción de prueba completa desde un celular, con su radicado; aparece en `/admin/inscritos`.
- [ ] Exportación a Excel probada con Administración, y rechazada con Coordinación y Consulta.
- [ ] Alertas: monitor externo sobre `/api/salud` y `/api/salud/respaldo`, y un aviso de prueba recibido.
- [ ] Mientras no haya plan de pago en Vercel: copias desde un equipo de confianza (`npm run respaldo:instalar`).
- [ ] Copias: una copia real restaurada en una base de prueba.
- [ ] Prueba de carga contra un **preview** con la base de pruebas (no contra producción).
- [ ] `robots.txt` y `sitemap.xml` con el dominio definitivo.

## Panel y permisos

| Rol | Países | Detalle sensible (género, poblaciones, ingresos) | Exporta | Gestiona usuarios |
|---|---|---|---|---|
| Administración | todos | sí | sí (con esas columnas) | sí |
| Coordinación de país | solo los asignados (sin países = no ve nada) | no (solo agregado) | no | no |
| Consulta | solo los asignados (sin países = no ve nada) | no (solo agregado) | no | no |

El alcance se aplica en el servidor en cada consulta y cada exportación queda registrada en `auth_auditoria`. Solo Administración envía
recordatorios, los correos de cada fase (`/admin/correos`) y reenvía correos.

## Arquitectura

```
src/app/            solo rutas: páginas finas que montan módulos
src/modules/        convocatoria (landings) · inscripcion (formulario, API y panel de inscritos) · auth (sesión, usuarios)
src/shared/         config, db, http, seguridad, validación y UI común
```

Un módulo importa solo de `src/shared/` y de sí mismo (`tests/arquitectura.test.ts` lo vigila). Detalles y
decisiones en `PLAN.md` y `CLAUDE.md`.
