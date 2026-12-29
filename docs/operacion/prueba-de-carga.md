# Prueba de carga

`npm run carga -- http://localhost:3105 1000 30` manda inscripciones **falsas** de Uruguay a una copia del sitio con su propia base. Se niega a
correr contra el dominio público. Turnstile frena robots: el sitio de prueba usa la clave de prueba de Cloudflare
(`1x0000000000000000000000000000000AA`). Al terminar, borra la base de prueba.

## Resultado del 24 de diciembre de 2026

En un solo equipo de 4 núcleos, que corría a la vez el sitio, la base y las 1.000 personas simuladas, con 12.000 inscripciones ya guardadas y
Cloudflare simulado (80 ms):

| Prueba | Resultado |
|---|---|
| 1.000 personas llegan en 30 s y hacen el recorrido completo | Ningún error. La mitad de los envíos tardó entre 0,6 y 1,4 s o menos, según la corrida. |
| 1.000 personas envían en el mismo instante | Ningún error. Todas en 5,9 s: unas 170 por segundo. |

Las 2.000 inscripciones confirmadas a la persona estaban en la base, sin repetidas. Se esperan 5.000 en el día más fuerte.

**Lo que se corrigió:** dos consultas de cada envío no usaban su índice y recorrían todas las inscripciones; con miles, cada envío habría
sido más lento y más caro para la base. Una prueba automática lo vigila.

## Lo que esta prueba no dice

- No mide Vercel, MongoDB Atlas, Cloudflare ni Amazon SES reales, ni la red del celular.
- **Atlas es el punto por revisar.** Cada persona hace unas 45 operaciones en la base durante todo el recorrido, 13 de ellas al enviar. Con 1.000 personas
  llenando el formulario durante 20 minutos son unas 40 por segundo, pero un pico al abrir puede pasar de 100. El plan gratuito de Atlas
  tiene un tope de operaciones por segundo (100, según lo que recordamos: hay que confirmarlo en su página) y al pasarlo hace esperar.
  Conviene un plan de pago de Atlas al menos del 14 de enero al 16 de febrero.
- **60 envíos por conexión cada 15 minutos** (`RATE_LIMIT_INSCRIPCION`). En un colegio donde más de 60 estudiantes envíen a la vez con la misma
  red, el siguiente debe esperar unos minutos; no pierde lo escrito. Se puede subir en Vercel antes de una jornada así.
