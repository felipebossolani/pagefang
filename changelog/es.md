# Novedades

PageFang sigue el [Versionado Semántico](https://semver.org/lang/es/). Mientras la versión empiece por 0, todo puede cambiar.

## 0.5.0 (2027-01-01)

- Las páginas de un PDF se convierten en imágenes JPG o PNG. Elige las páginas y una resolución para pantalla o para impresión. Cada imagen se abre de nuevo y se compara con la página antes de la descarga.
- En el móvil, las imágenes se pueden compartir directamente con otra aplicación.
- Una forma de avisar de un problema o sugerir algo, con issues públicas de GitHub. Nada se envía por su cuenta, y no se rellena nada sobre tu documento.

## 0.4.1 (2027-01-01)

- Firefox: después de recargar la página, Dividir muestra el campo de la opción elegida.

## 0.4.0 (2027-01-01)

- Abre los PDF que no piden contraseña pero tienen restricciones, como no editar. Avisa antes, porque el archivo nuevo no tendrá esas restricciones. Los PDF que piden contraseña se siguen rechazando.

## 0.3.0 (2027-01-01)

- Reducir ahora se ajusta a un límite: escribe el tamaño máximo permitido y usa la fuerza más suave que llegue. Si las páginas fueran a quedar difíciles de leer, lo dice y se detiene antes.
- Dividir ahora crea partes de hasta un tamaño, como 5 MB cada una.
- Las fotos se convierten en PDF. Cada JPG o PNG es una página, con la calidad original, sin el lugar, la fecha ni la cámara guardados en ella. También puedes unir fotos con PDF.
- Unir y dividir conservan los marcadores, el título y el autor.
- Después de crear un PDF, un botón lo lleva a Reducir.
- Nueva sección sobre lo que PageFang no hace, y por qué.

## 0.2.0 (2027-01-01)

- Una página para cada herramienta: comprimir, unir, dividir y organizar, con pasos y respuestas. La herramienta funciona allí mismo.
- Tres artículos: cómo saber si un sitio sube tu PDF, PageFang medido contra Ghostscript y qué puede perder un PDF.
- Las actualizaciones ya no se mezclan con los archivos guardados para usar sin internet.
- Mapa del sitio, reglas para robots y datos estructurados, para que buscadores y asistentes de IA encuentren las páginas.

## 0.1.4 (2027-01-01)

- Las novedades se abren en una ventana en la misma página, en vez de una página aparte.
- La sección del autor y el crédito del pie ya no están en la página.

## 0.1.3 (2027-01-01)

Primera versión sin la etiqueta de beta.

- Nueva página de novedades en el sitio, en inglés, portugués y español.
- Sección del autor más corta, con un enlace a su sitio, y un pie de página más simple.
- Hecho con Blood 0.0.30. El motor compilado es idéntico, byte a byte, al de la 0.1.0-beta.2.

## 0.1.0-beta.2 (2027-01-01)

PDFang ahora es **PageFang**, en [pagefang.com](https://pagefang.com). El motor funciona exactamente igual que antes.

- Nombre, logo, imágenes para compartir y videos nuevos.
- Servido por Cloudflare como archivos estáticos. La dirección anterior en github.io deja de funcionar.
- La regla que bloquea conexiones con otros servidores ahora también cubre los procesos que leen el PDF.
- Los archivos descargados terminan en `-pagefang.pdf`.

## 0.1.0-beta.1 (2026-12-31)

Primera beta pública.

- **Reducir** con tres intensidades, con comparación de antes y después.
- **Unir** archivos en cualquier orden, con rangos de páginas para cada uno.
- **Dividir** por rangos, cada cierto número de páginas o una página por archivo, en ZIP.
- **Organizar:** reordenar, girar y eliminar páginas, con deshacer y rehacer.
- Cada archivo nuevo se vuelve a leer y se compara con el original antes de ofrecer la descarga.
- Funciona sin internet después de la primera visita. Inglés, portugués y español.

Límites conocidos:

- Los PDF protegidos no se abren.
- Unir y dividir no conservan marcadores ni campos de formulario editables. La página lo avisa antes.
- No se ha probado en un teléfono real.
