# Copias de seguridad

Cada copia trae toda la base, comprimida y cifrada, y se guarda fuera de MongoDB y de Vercel. La app solo puede crear
copias: no puede abrirlas, leerlas ni borrarlas. Están **desactivadas** hasta completar estos pasos.

## Puesta en marcha

1. **Bucket en Amazon S3**, privado, con «Block all public access» y versionado activos. Reglas de ciclo de vida:

   | Prefijo | Se borra a los |
   |---|---|
   | `frecuentes/` | 2 días |
   | `diarias/` | 30 días |

   Con versionado, agrega también el borrado de versiones no actuales a los mismos días. Si no, nunca se borran del todo.
2. **Usuario de AWS** exclusivo, solo con este permiso (cambia el nombre del bucket):

   ```json
   { "Version": "2012-10-17", "Statement": [{ "Effect": "Allow", "Action": "s3:PutObject", "Resource": "arn:aws:s3:::NOMBRE-DEL-BUCKET/*" }] }
   ```
3. **Claves de cifrado**, en un equipo de confianza y una carpeta fuera del proyecto:

   ```bash
   npm run respaldo:claves -- D:\claves
   ```

   La pública va en Vercel. La privada y su contraseña las guardan **dos personas**, en lugares distintos.
   **Si se pierden, ninguna copia se puede abrir.**
4. **Variables en Vercel** (Production): `CRON_SECRET`, las cuatro `RESPALDO_S3_*` y `RESPALDO_CLAVE_PUBLICA`.
5. **Tarea cada 30 minutos.** Con el plan de pago activo, crea `vercel.json` en la raíz y vuelve a desplegar. No lo
   agregues en el plan gratuito: solo admite tareas diarias y el despliegue puede fallar.

   ```json
   { "crons": [{ "path": "/api/cron/respaldo", "schedule": "*/30 * * * *" }] }
   ```

   Fuera de la convocatoria basta una diaria (`"0 8 * * *"`, 3:00 a. m. en Bogotá). En ese caso apaga el monitor de
   `/api/salud/respaldo`, que exige una copia de menos de 75 minutos.
6. **Restaura una copia** (abajo). Una copia que nunca se restauró no cuenta.

## Provisional: copias desde un equipo, sin el plan de pago

Un equipo de confianza con Windows lee la base cada hora, cifra la copia y la deja en una carpeta que Google Drive para
escritorio sube solo. No depende de Vercel ni de publicar cambios, y no necesita credenciales de Google.

1. **Unidad compartida de Drive** con acceso solo para dos personas, y Drive para escritorio instalado en el equipo.
2. **Usuario de MongoDB Atlas exclusivo y de solo lectura** (rol `read` sobre la base de la convocatoria: el nombre es
   el de `MONGODB_DB` en Vercel). La instalación rechaza un usuario que pueda escribir.
3. En PowerShell, desde la carpeta del proyecto. La carpeta aparte evita que las copias dependan de la rama abierta:

   ```powershell
   git worktree add --detach ..\convocatoria-respaldos feature/etapa-1-asegurar
   cd ..\convocatoria-respaldos
   npm ci
   mkdir C:\claves-convocatoria
   npm run respaldo:claves -- C:\claves-convocatoria
   npm run respaldo:instalar
   ```

   La instalación pide la clave pública, la carpeta de Drive y la cadena de conexión, hace la primera copia y crea la
   tarea de Windows «Copias convocatoria».
4. **Comprueba en drive.google.com** que el archivo llegó: el programa sabe que lo escribió en el equipo, no que Drive lo subió.
5. Mueve la clave privada fuera del equipo (dos personas, dos lugares) y **restaura una copia**.

Límites: solo copia con el equipo encendido y la sesión abierta. Si se saltó una hora, copia al volver. Si falla, muestra
un aviso en ese equipo, pero no avisa si está apagado. Se conservan 2 días de copias por hora y 30 días de copias diarias.
La cadena de conexión queda en `.env.respaldo.local`, sin cifrar: usa un equipo con contraseña y disco cifrado.

Para quitarlo: `Unregister-ScheduledTask "Copias convocatoria"` y borra el usuario de Atlas.

## Restaurar

Siempre en una base **nueva y vacía**. Si tiene algo, el comando se detiene sin escribir. En PowerShell:

```powershell
$env:RESTAURAR_URI="<uri de atlas>"; $env:RESTAURAR_DB="convocatoria_restaurada"
npm run respaldo:restaurar -- C:\ruta\copia.jcresp D:\claves\respaldo-convocatoria-privada.pem
```

El comando comprueba que la copia esté completa y sin alterar, y compara el número de documentos. Para usarla en
producción: pon los países en `mantenimiento`, revisa la base restaurada, cambia `MONGODB_DB` en Vercel y vuelve a desplegar.
Conserva la base anterior hasta confirmar que todo está bien. Al terminar un ensayo, borra la base de prueba: tiene datos
reales.

Una copia vieja puede traer de vuelta a personas que pidieron borrar sus datos. Después de restaurar, repite los borrados
hechos desde la fecha de la copia.

## Límites

- Se podrían perder hasta 30 minutos de inscripciones.
- No es una foto de un instante: lo que se guarda mientras corre la copia puede quedar o no en ella.
- Se avisa si la copia falla o si trae 5 % menos inscripciones que la anterior.
