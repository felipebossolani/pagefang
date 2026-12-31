# PDFang

[English](README.md) · [Português](README.pt-BR.md) · [Español](README.es.md)

Reduce PDF en el navegador, sin subirlos. El motor está escrito en [Blood](https://github.com/anomalyco/blood) y funciona como WebAssembly.

![El nombre PDFang, con dos colmillos mordiendo una hoja de papel](web/cards/es.png)

**[Abrir PDFang](https://felipebossolani.github.io/pdfang/es/)** · [Ver el video](docs/media/pdfang-es.mp4)

**Estado:** reducir ya funciona, también sin internet. Unir, dividir y organizar es lo siguiente.

![Un PDF cae en la página, dos colmillos lo muerden y pasa de 54,4 MB a 5,6 MB](docs/media/pdfang-es.gif)

## Qué hace

- **Mordisco** no cambia ningún píxel. **Mordida** lleva las imágenes a unos 150 dpi. **Hasta la última gota** baja a unos 100 dpi, y las fotos se ven menos nítidas.
- El texto, los vectores y las fuentes nunca se convierten en imagen. Se conservan formularios, marcadores, enlaces, adjuntos y etiquetas.
- Antes de ofrecer la descarga, vuelve a leer el archivo nuevo, lo compara con el original y dibuja algunas páginas de ambos. Si algo no coincide, no hay descarga.
- Los archivos firmados exigen tu confirmación. Los protegidos y dañados se rechazan, con el motivo.
- Sin subidas, cuentas, cookies, anuncios ni analíticas. En inglés, portugués y español.

## Cómo ejecutarlo

Necesitas Node.js 22 o posterior, clang 16 o posterior, wasm-ld y **Blood 0.0.29** (versión fija).

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala las herramientas de desarrollo |
| `npm run build:engine` | Compila el motor a WebAssembly |
| `npm run build:web` | Monta el sitio en `dist/` |
| `npm run serve` | Lo sirve en http://localhost:4173 |
| `npm test` | Prueba el motor con qpdf y Poppler |
| `npm run test:browser` | Prueba la página en navegadores reales |

## Números

- Motor: 265 KB con gzip, sin imports de WASM.
- De los 2616 archivos del corpus veraPDF, 2607 pasaron con todas las fuerzas y 9 se rechazaron con motivo (protegidos, dañados o que no son PDF).

Más en [soporte de PDF](docs/pdf-support.md) y [decisiones](docs/decisions.md), en inglés.

## Créditos

Creado por Felipe Bossolani: [X](https://x.com/felipebossolani), [GitHub](https://github.com/felipebossolani).

Vistas previas de [PDF.js](https://github.com/mozilla/pdf.js). Tipografía [Archivo](https://github.com/Omnibus-Type/Archivo). Proyecto independiente, sin relación con Blood, Adobe, Stirling PDF ni BentoPDF.

## Licencia

[MIT](LICENSE), copyright 2026 Felipe Bossolani. Las licencias de terceros están en [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
