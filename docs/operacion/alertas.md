# Alertas

Hay dos caminos, y se necesitan los dos.

## 1. La app avisa lo que ella ve

Por correo, a las direcciones de `ALERTAS_CORREO` (requiere las variables de Amazon SES). La misma alerta no se repite antes
del tiempo indicado, y nunca lleva datos de inscritos.

| Alerta | Se repite cada |
|---|---|
| Fallan envíos de inscripciones | 15 min |
| El formulario de un país no carga | 15 min |
| Falta la clave de Turnstile, o Cloudflare no responde | 15 min |
| Fallan correos de confirmación | 60 min |
| Una persona pidió otra vez sus accesos de la fase 2 y el correo no salió | 60 min |
| Falló la copia de seguridad, o trae menos inscripciones | 60 min |

Los textos están en `src/shared/alertas/config.ts`.

## 2. Un monitor externo avisa cuando la app no responde

Si se cae Vercel, la base o Amazon SES, la app no puede avisar. Crea una cuenta en un servicio de monitoreo y agrega:

| Dirección | Cada | Alerta si |
|---|---|---|
| `https://convocatoria.tocaunavida.org/api/salud` | 1 min, o lo mínimo del plan | no responde 200 dos veces seguidas |
| `https://convocatoria.tocaunavida.org/` | 5 min | no responde 200 |
| `https://convocatoria.tocaunavida.org/api/salud/respaldo` | 15 min, con las copias activas | no responde 200 |

Configura el aviso por correo y también al celular, a dos personas. `/api/salud` hace una escritura mínima, así que también
detecta una base llena o en solo lectura.

## Qué hacer cuando llega una

1. Abre el sitio y `/api/salud` desde el celular, con datos móviles.
2. Mira el estado de Vercel, MongoDB Atlas y Cloudflare.
3. Si empezó después de publicar, vuelve a la versión anterior en Vercel (*Deployments → Promote to Production*).
   **Ojo:** una versión anterior al control de países (`dcb7855`) ignora lo guardado en «Países y fechas» y vuelve a mandar
   `CONVOCATORIA_CONFIG`. Antes de volver a una de esas, comprueba que la variable tenga el estado actual de cada país. Un
   despliegue viejo conserva la variable con la que se construyó: si la cambiaste, haz *Redeploy* de ese despliegue.
   **Correos compartidos:** desde diciembre de 2026 dos personas con el mismo correo tienen cada una su avance. Una versión
   anterior a ese cambio (decisión 69) no puede leer esos avances: fallan los borradores y la lista de Incompletas. La
   inscripción y sus datos no se afectan. Es mejor corregir hacia adelante que volver a una de esas versiones.
   **Formulario:** una versión anterior a la pantalla «Formulario» ignora lo que se publicó ahí y vuelve al formulario del
   código (decisión 94).
   **Fase 2:** en una versión anterior a la página del postulante (decisión 95) no existe `/fase-2`: los enlaces ya enviados
   dejan de abrir, y se pueden cambiar los accesos aunque la fase 2 esté confirmada. Desde que salga el primer correo con
   accesos, corrige hacia adelante.
   **Correos:** una versión anterior a «Correos» ignora las plantillas del panel y no sabe a quién ya se le escribió desde ahí.
   Los registros se conservan y vuelven a contar al regresar a la versión nueva.
   **Ciudades:** una versión anterior a «Ciudades» (`65beee1`) usa otra vez las del código: quien eligió una agregada en el panel aparece
   como «Otra ciudad», y la fase 1 no reconoce el criterio de ingresos. No vuelvas si ya se cambió una ciudad.
   **Segundo paso:** una versión anterior (decisión 128) no lo pide: se entra solo con la contraseña. Al volver a la nueva, sigue activo.
4. Si va a tardar, pon el país en `mantenimiento`: quien está llenando el formulario conserva sus respuestas.
5. Al terminar, haz una inscripción de prueba y anota qué pasó.
