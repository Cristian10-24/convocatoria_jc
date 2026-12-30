# Conectar ZapSign

## Mientras no esté conectado

- Funciona: ver quién tiene cupo, la lista de espera, las plantillas, enviar una vez el enlace por correo, WhatsApp y el seguimiento.
- No funciona: saber quién firmó, los recordatorios por correo, el correo al acudiente y avisar a la lista de espera que no quedó.
- Todos aparecen «Sin datos», también cuando termina el plazo. Hay que mirar en ZapSign quién firmó.
- Pasar o devolver un cupo pide confirmar que se revisó en ZapSign y escribir el motivo.

## La conexión

El panel solo lee de ZapSign: en qué va cada contrato. **Falta probarlo con una cuenta real**: hasta hoy solo se ha probado con
respuestas simuladas, escritas con la documentación de sus paquetes públicos.

## Antes

- Una cuenta de ZapSign con acceso a la API. Confirmar con ZapSign que el plan lo incluye.
- Una plantilla por país y edad y, si hace falta, por ciudad. Los campos que se piden:
  - Participante: número de documento, nombre completo y ciudad.
  - Acudiente, solo en las de menores: los mismos tres y su correo. Conviene que el nombre del campo diga «acudiente»: «Documento del acudiente».
- En las de menores, el acudiente debe quedar como segundo firmante.

## Pasos

1. En Vercel, en las variables de producción, agregar `ZAPSIGN_TOKEN` con la clave y `ZAPSIGN_ENTORNO` con `produccion`. La clave no se
   envía por chat ni por correo, ni se pone en el código.
2. Volver a desplegar.
3. En el panel, «Contratos» y luego «Plantillas»: pegar el enlace de cada una (solo Administración).

## Prueba con la cuenta real

Usar personas del equipo, nunca a quienes participan. Un documento de una plantilla de mayores y otro de una de menores, firmados paso a
paso. En cada paso revisar en ZapSign qué responde la API al consultar ese documento:

| Qué se revisa | Si es distinto, se cambia en |
|---|---|
| Que lo escrito llegue en `answers`, con el nombre de cada campo | `src/modules/contratos/lectura.ts` |
| Que `signers` traiga a cada persona con su `signed_at` | `src/modules/contratos/lectura.ts` |
| Que el acudiente tenga su `sign_url` | `src/modules/contratos/lectura.ts` |
| Que la lista de documentos incluya los que nacen de una plantilla | `src/modules/contratos/zapsign.ts` |

Las respuestas simuladas están en `tests/zapsign-simulado.ts`: hay que dejarlas iguales a las reales, sin datos personales.

## Si algo falla

- **«ZapSign no responde»**: se conservan los últimos estados. No se envían recordatorios ni se pasan cupos con una lectura de más de 30 minutos.
- **Documentos sin reconocer**: alguien escribió otro número o no lo escribió. Se unen a mano desde el aviso.
