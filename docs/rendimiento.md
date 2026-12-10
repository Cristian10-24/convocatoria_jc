# Rendimiento · ciclos de Lighthouse (rama `feature/meta-y-velocidad`)

Método: build de producción local (`next build` + `next start`), Lighthouse 12.6 en **celular** (aceleración
simulada por defecto: 4G lenta, CPU ×4), **mediana de 3 corridas** por página. Formato: puntaje · LCP · TBT · CLS.
Meta: LCP < 2,5 s y puntaje ≥ 80 en `/`, `/uruguay` e `/inscripcion/uruguay`.

Máquina de prueba: `benchmarkIndex` 889 (algo más lenta que una PC típica: infla un poco TBT y LCP simulados).

| Ciclo | Cambio | `/` | `/uruguay` | `/inscripcion/uruguay` | ¿Se queda? |
|---|---|---|---|---|---|
| 0 | Base (main + Tarea 1) | 64 · 4,9 s · 748 ms · 0 | 49 · 4,9 s · 3 512 ms · 0,006 | 58 · 4,2 s · 1 915 ms · 0 | — |
| 1 | Texto del inicio de /uruguay entra con CSS (sin esperar al JS) | 57 · 5,0 s · 1 240 ms · 0 | 47 · 4,9 s · 6 190 ms · 0,019 | 58 · 4,3 s · 1 463 ms · 0 | **No**: el LCP no cambió (pasó a ser el título). Revertido. |
| 2 | Animaciones decorativas infinitas de /uruguay (halo y brillo de botones, trazos, banderas, pulsos, Ken Burns) arrancan 2,5 s después de la carga o con la primera interacción | 57 · 4,9 s · 1 287 ms · 0 | 51 · 4,9 s · 2 642 ms · 0 | 59 · 4,2 s · 1 584 ms · 0 | **Sí**: TBT de /uruguay −25 % frente al ciclo 0, CLS 0. El diseño se ve igual pasados 2,5 s. |

| 3 | CSS incrustado en el HTML (`experimental.inlineCss`) | 63 · 4,9 s · 766 ms · 0 | 51 · 4,8 s · 2 975 ms · 0 | 57 · 4,2 s · 1 816 ms · 0 | **No**: la métrica simulada no cambia y el HTML de /uruguay pasa de 123 a 323 KB. Con aceleración aplicada mejora el primer pintado (`/` 2,9→2,7 s, `/uruguay` 4,1→3,2 s) pero empeora el LCP de /uruguay (6,7→6,9 s). Revertido. |
| 4 | El formulario muestra ya en el HTML el encabezado (logo, país) y el título del primer paso mientras carga el JavaScript (antes: esqueleto sin texto) | 59 · 4,9 s · 1 071 ms · 0 | 50 · 4,8 s · 3 329 ms · 0 | **60 · 4,1 s · 1 484 ms · 0** (primer pintado 1,9 → 0,9 s) | **Sí**: la persona ve contenido real antes. El LCP sigue siendo el título del paso cuando el formulario se monta. |

`/` y el formulario no cambian en el ciclo 2 (el cambio es solo de /uruguay); sus variaciones son ruido (±500 ms de TBT).

## Resultado: antes y después (simulado, mediana de 3)

| Página | Antes (ciclo 0) | Después (ciclo 4) |
|---|---|---|
| `/` | 64 · LCP 4,9 s · TBT 748 ms · CLS 0 | 59 · LCP 4,9 s · TBT 1 071 ms · CLS 0 (sin cambios de código: ruido) |
| `/uruguay` | 49 · LCP 4,9 s · TBT 3 512 ms · CLS 0,006 | 50 · LCP 4,8 s · TBT 3 329 ms · CLS 0 (ciclo 2: 51 · TBT 2 642 ms) |
| `/inscripcion/uruguay` | 58 · LCP 4,2 s · FCP 0,9→ver · TBT 1 915 ms | 60 · LCP 4,1 s · FCP 0,9 s (antes 1,9 s) · TBT 1 484 ms |

**No se llegó a la meta** (LCP < 2,5 s y puntaje ≥ 80). Me detuve tras el ciclo 4: lo que queda no se resuelve con
más ajustes de código en esta máquina. Qué lo impide:

1. **La medición local penaliza el LCP de una forma que no ocurre en la red real.** En localhost el JavaScript de
   Next/React llega al instante y se ejecuta antes del primer pintado; la simulación de Lighthouse suma ese trabajo
   (×4) al LCP. Por eso `/` da LCP 4,9 s simulado con un LCP observado de 1,0 s. Para la cifra real hay que medir el
   preview de Vercel (red y CDN reales) o PageSpeed Insights sobre el dominio.
2. **La máquina de prueba es lenta** (`benchmarkIndex` 889): el TBT simulado sale inflado y varía ±500–2 000 ms entre
   corridas, más que el efecto de muchos cambios.
3. **La base de JavaScript es la del framework** (~120 KB de React/Next en todas las páginas); framer-motion ya se
   carga diferido y las landings ya son componentes de servidor. Bajarla exigiría cambiar de arquitectura.
4. **En /uruguay el LCP es el título que entra palabra por palabra** (animación del diseño). Quitar esa entrada
   bajaría el LCP pero cambia el diseño entregado (regla de CLAUDE.md), así que no lo hice.
5. **El formulario se dibuja solo en el navegador** (lee el borrador de sessionStorage): su LCP siempre espera al JS.
   Dibujarlo en el servidor es un cambio grande del formulario, fuera de «debe seguir funcionando igual».

Siguientes pasos sugeridos: medir el preview con Lighthouse desde el navegador ya con sesión en Vercel (o PageSpeed
Insights en producción tras el merge) y decidir con esos números si vale la pena el punto 4 o 5.

## Diagnóstico (después del ciclo 2)

- **El LCP simulado no refleja lo que ve la persona en localhost.** En `/` el LCP *observado* es 1,0 s (igual al
  primer pintado), pero el simulado da 4,9 s: en localhost el JavaScript llega y se ejecuta antes del primer pintado,
  y la simulación suma ese trabajo (×4) al LCP. Pasa en las tres páginas.
- **Con aceleración aplicada** (`--throttling-method=devtools`, la red y la CPU se frenan de verdad) el problema real
  es el **primer pintado**: 2,9 s en `/`, 4,1 s en `/uruguay` y 5,3 s en el formulario. Lo frenan las hojas de estilo
  que bloquean el renderizado (4–5 archivos por página), el HTML pesado (`/uruguay` 123 KB) y, en el formulario, que
  el contenido solo aparece cuando corre el JavaScript.

| Ciclo (devtools) | `/` | `/uruguay` | `/inscripcion/uruguay` |
|---|---|---|---|
| 2 | 64 · FCP 2,9 s · LCP 2,9 s · TBT 744 ms | 57 · FCP 4,1 s · LCP 6,7 s · TBT 367 ms | 68 · FCP 5,3 s · LCP 5,8 s · TBT 5 ms |
