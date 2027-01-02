# Cómo funciona PageFang

[English](how-it-works.md) · [Português](how-it-works.pt-BR.md) · [Español](how-it-works.es.md)

Todas las herramientas siguen los mismos tres pasos: suelta el archivo, di qué quieres y descarga el resultado. Los documentos que se ven aquí son inventados.

**[Míralo todo en un minuto](media/how-it-works-es.mp4)**

## Comprimir PDF

1. Suelta un PDF en la página o elige el archivo.
2. Elige la fuerza. **Mordida** es la predeterminada y sirve para leer e imprimir a diario. Si el sitio tiene un límite de tamaño, elige **Ajustar a un límite** y escríbelo.
3. Desliza entre antes y después, al 100 %, y descarga.

[Abrir esta herramienta](https://pagefang.com/es/comprimir-pdf/)

![Grabación de la herramienta: Comprimir PDF](media/how-shrink-es.gif)

## Unir PDF

1. Suelta todos los archivos a la vez. Las fotos pueden ir junto con los PDF.
2. Arrastra para ordenar o usa las flechas. Para usar solo algunas páginas de un archivo, escribe así: `1-3, 5`.
3. Haz clic en **Unir** y descarga un solo PDF.

[Abrir esta herramienta](https://pagefang.com/es/unir-pdf/)

![Grabación de la herramienta: Unir PDF](media/how-merge-es.gif)

## Dividir PDF

1. Suelta un PDF y elige **Dividir**.
2. Escribe las páginas. Cada tramo es un archivo: `1-3, 5` crea dos. También puedes cortar cada cierto número de páginas, crear un archivo por página o fijar el tamaño máximo de cada parte.
3. Haz clic en **Dividir**. Si son varios archivos, vienen en un ZIP.

[Abrir esta herramienta](https://pagefang.com/es/dividir-pdf/)

![Grabación de la herramienta: Dividir PDF](media/how-split-es.gif)

## Organizar páginas

1. Suelta un PDF y elige **Organizar**.
2. Arrastra las páginas para reordenarlas. Selecciona una o más para girarlas o eliminarlas. Puedes deshacer cada paso, y todo funciona también con el teclado.
3. Haz clic en **Crear el nuevo PDF** y descárgalo.

[Abrir esta herramienta](https://pagefang.com/es/organizar-pdf/)

![Grabación de la herramienta: Organizar páginas](media/how-organize-es.gif)

## JPG a PDF

1. Suelta fotos JPG o PNG. En el móvil, elígelas de la galería.
2. Ponlas en orden y gira las que estén acostadas.
3. Haz clic en **Crear el PDF**. Cada foto es una página, con la calidad original y sin el lugar ni la cámara guardados en ella.

[Abrir esta herramienta](https://pagefang.com/es/jpg-a-pdf/)

![Grabación de la herramienta: JPG a PDF](media/how-photos-es.gif)

## PDF a JPG

1. Suelta un PDF y elige **A JPG**.
2. Escribe las páginas o déjalo vacío para todas. Elige JPG o PNG, y pantalla o impresión.
3. Haz clic en **Crear las imágenes**. En el móvil, también puedes compartirlas directamente con otra aplicación.

[Abrir esta herramienta](https://pagefang.com/es/pdf-a-jpg/)

![Grabación de la herramienta: PDF a JPG](media/how-images-es.gif)

## Qué pasa con tu archivo

1. **El navegador lo abre.** La página lee el archivo en tu dispositivo. No se sube, y el navegador impide que la página se conecte a otros servidores.
2. **El motor trabaja.** El motor está escrito en Blood y funciona como WebAssembly en un worker separado. Si falla o se queda sin memoria, solo se detiene ese worker. El archivo original nunca cambia.
3. **El resultado se comprueba.** La página vuelve a leer el nuevo PDF y lo compara con el original. Después dibuja una muestra de páginas de ambos con PDF.js y las compara. Las imágenes hechas de páginas se abren de nuevo y se comparan con el dibujo.
4. **Lo descargas.** Si una comprobación falla, no hay descarga, y la página dice por qué. El resultado indica qué se comprobó y qué no.

Lo que se conserva, se deja fuera o se rechaza está en [PDF support](pdf-support.md), en inglés. ¿Algo no funcionó? [Cuéntanos](https://github.com/felipebossolani/pagefang/issues/new/choose).
