# Cuentas del viaje a Mar del Plata

HTML, CSS y JavaScript estáticos, publicados en [GitHub Pages](https://nioddo.github.io/calculadora-alquiler-mardel/). No requieren compilación. Las cuentas compartidas se guardan en la Firebase Realtime Database existente.

## Usar la página

1. Elegí tu nombre.
2. Para cargar algo que pagaste, escribí el monto **total**, la moneda y el detalle.
3. Elegí **Todos**, **Elegir personas** o **Sólo yo**. Los nombres marcados participan; el que pagó también puede quedar afuera. Para una sola persona, dejá sólo su nombre marcado.
4. Revisá cuánto le toca a cada persona y tocá **Guardar gasto**.
5. Mirá **A quién le tenés que pasar plata** y **Te tienen que pasar**. El saldo puede dar cero aunque todavía tengas que hacer o recibir transferencias.
6. Después de transferir, tocá **Ya se lo pagué** dos veces. **Deshacer** permite corregir una carga o devolución.

Los gastos se devuelven a quien los pagó. Las deudas recíprocas se compensan por pareja y en la misma moneda; pesos y dólares se mantienen separados. El alquiler conserva el reparto por noches. Los centavos de un reparto se distribuyen sin cambiar el monto total.

## Entradas y calendario

| Fecha | Personas | Páginas del PDF original |
| --- | --- | --- |
| 19/01/2027, 23:30 | Nico, Luca, Valen, Lucho | 7 a 10, en ese orden |
| 26/01/2027, 23:30 | Nico, Luca, Valen, Lucho, Julián, Santi | 1 a 6, en ese orden |

Wasabi, La Carpa, Ruta 11 km 10,5. Las entradas aparecen junto al pasaje de tren en cada pestaña personal, usando su mismo formato. El calendario muestra ambas fechas como eventos normales. Cada PDF en `entradas/FECHA/PERSONA.pdf` contiene una sola entrada original y pide la misma contraseña que los pasajes. La asignación es fija: no cambia al reordenar personas o actualizar cuentas. Las imágenes y los QR se verificaron contra el original. El afiche del 26 dice «diciembre», pero el detalle del ticket dice **martes 26 de enero de 2027**, coincidiendo con la fecha solicitada.

Para regenerarlos a partir del documento original proporcionado:

```sh
uv run --with pymupdf python scripts/prepare-tickets.py "ruta/Tickets Wasabi.pdf"
```

La contraseña se ingresa por consola. No subir el PDF original sin protección ni las previsualizaciones de `.work/`.

## Guardado y actualización

La banda superior distingue una copia local de un guardado confirmado por el grupo. Si falla la conexión, las cargas se conservan en una cola del navegador y se reintentan al reconectar, incluso después de recargar la página. No borrar los datos del navegador mientras queden cambios pendientes. Abrir la página por primera vez y descargar los PDF requiere conexión.

Antes de escribir, se obtiene la última versión de Firebase. Las altas, bajas y ediciones se combinan por ID y se guardan con `ETag` / `if-match`; un conflicto de versión se vuelve a intentar. Dos cambios incompatibles del mismo campo se resuelven con el último guardado; una eliminación remota prevalece sobre una edición de ese mismo registro.

Para actualizar la versión publicada, subir a la rama **main** el HTML, `trip-core.js`, `trip-sync.js`, `entradas/` y los demás archivos del proyecto. GitHub Pages está configurado para publicar la raíz de esa rama. Los visitantes deben recargar la página para usar la nueva versión; los gastos se comparten automáticamente sin volver a publicar.

Referencias: [GitHub Pages: sitios estáticos](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages), [Firebase: escrituras condicionales](https://firebase.google.com/docs/database/rest/save-data#section-conditional-requests).

## Verificación local

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

Las pruebas de navegador levantan un servidor local y simulan Firebase: no escriben en las cuentas reales. Cubren selección, reparto, saldos, devoluciones, calendario, enlaces, concurrencia y recuperación de cargas sin conexión. Las capturas de escritorio y móvil quedan en `.work/`, ignorada por Git.
