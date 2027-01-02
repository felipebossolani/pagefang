# PageFang

[English](README.md) · [Português](README.pt-BR.md) · [Español](README.es.md)

Reduce, une, divide y organiza PDF, y convierte fotos en PDF y páginas en imágenes, en el navegador, sin subirlos. El motor está escrito en [Blood](https://github.com/anomalyco/blood) y funciona como WebAssembly.

Antes se llamaba PDFang.

![El nombre PageFang PDF, con dos colmillos mordiendo una hoja de papel](web/cards/es.png)

**[Abrir PageFang](https://pagefang.com/es/)** · [Ver el video](docs/media/pagefang-es.mp4) · [Cómo funciona](docs/how-it-works.es.md)

**Estado:** versión inicial. Todas las herramientas funcionan, también sin internet. Consulta las [novedades](changelog/es.md).

![Un PDF cae en la página y dos colmillos lo muerden. Después, sin internet, unas fotos se vuelven PDF y unas páginas, JPG](docs/media/pagefang-es.gif)

## Qué hace

- **Reducir:** **Mordisco** no cambia ningún píxel. **Mordida** lleva las imágenes a unos 150 dpi. **Hasta la última gota** baja a unos 100 dpi, y las fotos se ven menos nítidas. O escribe un límite de tamaño, y usa la fuerza más suave que quepa.
- **Unir:** varios archivos, en cualquier orden, con las páginas que quieras de cada uno.
- **Dividir:** tramos elegidos, cada tantas páginas, un archivo por página o partes de hasta un tamaño, en un ZIP.
- **Organizar:** arrastra, gira y elimina páginas, con deshacer y rehacer. Funciona con ratón, pantalla táctil y teclado.
- **Fotos a PDF:** JPG y PNG, una por página, con la calidad original y sin los datos de lugar y cámara guardados en ellas.
- **PDF a JPG o PNG:** las páginas que elijas, para pantalla o impresión. Cada imagen se abre de nuevo y se compara con la página dibujada. Si el JPG hiciera borroso un texto de color, esa página sale en PNG.
- En un PDF, el texto, los vectores y las fuentes nunca se convierten en imagen. Se conservan formularios, marcadores, enlaces, adjuntos y etiquetas.
- Cuando algo no puede pasar al unir o dividir, como adjuntos o formularios, la página lo avisa antes de empezar.
- Antes de ofrecer la descarga, vuelve a leer el archivo nuevo, lo compara con el original y dibuja algunas páginas de ambos. Si algo no coincide, no hay descarga.
- Los archivos firmados o con restricciones exigen tu confirmación. Los que piden contraseña y los dañados se rechazan, con el motivo.
- El propio navegador impide que la página y sus procesos auxiliares carguen o envíen datos a cualquier otro servidor; esa regla no cubre los enlaces que abres, las extensiones del navegador ni WebRTC.
- Sin subidas, cuentas, cookies, anuncios ni analíticas. En inglés, portugués y español.

## Comentarios

¿Encontraste un problema o echas algo en falta? [Abre una issue](https://github.com/felipebossolani/pagefang/issues/new/choose). Las issues son públicas, así que no adjuntes documentos privados. Los enlaces del sitio solo rellenan la versión, el idioma, la herramienta y el error.

## Cómo ejecutarlo

Necesitas Node.js 22 o posterior, clang 16 o posterior, wasm-ld y **Blood 0.0.30** (versión fija).

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala las herramientas de desarrollo |
| `npm run build:engine` | Compila el motor a WebAssembly |
| `npm run build:web` | Monta el sitio en `dist/` |
| `npm run serve` | Lo sirve en http://localhost:4173 |
| `npm test` | Prueba el motor con qpdf y Poppler |
| `npm run test:browser` | Prueba la página en navegadores reales |

## Números

- Motor: 331 KB con gzip, sin imports de WASM.
- De los 2616 archivos del corpus veraPDF, 2610 pasaron con todas las fuerzas y 6 se rechazaron con motivo (dañados o que no son PDF).

Más en [soporte de PDF](docs/pdf-support.md), [mediciones](docs/benchmarks.md) y [decisiones](docs/decisions.md), en inglés.

## Créditos

Creado por Felipe Bossolani: [X](https://x.com/felipebossolani), [GitHub](https://github.com/felipebossolani).

Las vistas previas, y las imágenes hechas de las páginas, las dibuja [PDF.js](https://github.com/mozilla/pdf.js). Tipografía [Archivo](https://github.com/Omnibus-Type/Archivo).

## Licencia

[MIT](LICENSE), copyright 2026 Felipe Bossolani. Las licencias de terceros están en [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
