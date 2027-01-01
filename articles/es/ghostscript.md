# PageFang y Ghostscript, medidos con los mismos archivos

**Respuesta corta:** en escaneados y fotos, Ghostscript creó archivos cerca de un 22 % más pequeños que la fuerza predeterminada de PageFang. PageFang quedó más cerca del original. Ghostscript es un programa que se instala y se usa desde la terminal. PageFang se abre en el navegador.

Ghostscript es gratuito, existe desde hace décadas y trabaja dentro de muchas herramientas de PDF. Comparamos su ajuste **/ebook**, que apunta a unos 150 ppp, con dos fuerzas de PageFang: Mordida, también cerca de 150 ppp, y Hasta la última gota, cerca de 100 ppp.

## Tamaño del archivo, en MB

| Archivo | Antes | Mordida | Última gota | Ghostscript |
|---|---|---|---|---|
| Contrato escaneado, 6 páginas | 12,82 | 2,04 | 0,74 | 1,57 |
| Guía ilustrada, 8 páginas | 14,72 | 1,44 | 0,53 | 1,12 |
| Solo texto, 200 páginas | 0,07 | 0,04 | 0,04 | 0,10 |
| Imágenes sin comprimir, 3 páginas | 22,83 | 0,16 | 0,03 | 1,81 |

Hasta la última gota da el archivo más pequeño en los cuatro casos porque guarda menos detalle. No es un método mejor.

## Diferencia visual

El cambio medio por color, de 0 a 255, en la página que más cambió. Cuanto menor, más cerca del original.

| Archivo | Mordida | Última gota | Ghostscript |
|---|---|---|---|
| Contrato escaneado | 4,31 | 6,27 | 6,82 |
| Guía ilustrada | 3,58 | 3,52 | 4,55 |
| Solo texto | 0,00 | 0,00 | 0,00 |
| Imágenes sin comprimir | 0,98 | 1,16 | 1,16 |

## Tiempo, en segundos

| Archivo | Mordida | Última gota | Ghostscript |
|---|---|---|---|
| Contrato escaneado | 1,40 | 1,04 | 0,77 |
| Guía ilustrada | 1,46 | 0,86 | 0,93 |
| Solo texto | 0,02 | 0,05 | 0,47 |
| Imágenes sin comprimir | 1,54 | 1,00 | 1,68 |

Estos tiempos son solo del motor de PageFang. En el navegador, comparar las páginas antes de la descarga lleva más tiempo y no se cuenta aquí.

## Cuándo usar cada uno

- **Ghostscript:** muchos archivos a la vez, scripts, imágenes CMYK para imprenta o el escaneado más pequeño a 150 ppp.
- **PageFang:** un archivo ahora, nada que instalar y un antes y después para juzgar con tus propios ojos.

## Cómo medimos

Linux, Ryzen 5 5600G, mediana de tres ejecuciones, con documentos que generamos nosotros. Cuatro archivos son una muestra pequeña, y los tuyos darán otros números. El script y el método están en el [repositorio](https://github.com/felipebossolani/pagefang/blob/main/docs/benchmarks.md), en inglés, para que puedas repetirlo. No medimos otros sitios de PDF, así que no afirmamos nada sobre ellos.
