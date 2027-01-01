# Cómo saber si un sitio sube tu PDF

**Respuesta corta:** abre la herramienta, apaga internet y úsala con un archivo sin importancia. Si sigue funcionando, ese trabajo se hizo en tu dispositivo. Si se detiene, el sitio necesita un servidor, y es probable que tu PDF vaya allí.

## La prueba de un minuto

1. Abre la herramienta de PDF y espera a que la página termine de cargar.
2. Apaga el Wi-Fi. En el móvil, usa el modo avión.
3. Elige un PDF de prueba, no un contrato real, y usa la herramienta.
4. Si aparece el archivo nuevo, ningún servidor participó.

Esta prueba tiene un punto débil. La página podría trabajar sin internet y enviar el archivo cuando vuelva la conexión. La siguiente prueba cubre eso.

## La prueba de la pestaña de red

1. En el ordenador, pulsa F12 y abre la pestaña **Red** (Network). En Mac, pulsa Option, Command e I.
2. Carga la herramienta y limpia la lista.
3. Elige un PDF de prueba de unos cuantos megabytes y usa la herramienta.
4. Busca una solicitud que envíe datos, marcada como POST o PUT, con un tamaño parecido al de tu archivo.

Las solicitudes pequeñas, que solo piden partes de la página, son normales. Una solicitud tan pesada como tu PDF es la subida.

## Qué significan las frases del sitio

- **"Los archivos se borran después de una hora"** significa que se subieron.
- **"Conexión segura"** significa que nadie lee el archivo por el camino. El sitio lo recibe igualmente.
- **"Procesado en tu navegador"** es una promesa que puedes comprobar con las dos pruebas de arriba.

## Qué no demuestran estas pruebas

Muestran lo que pasó esa vez. El sitio puede cambiar mañana, y una extensión del navegador puede leer páginas por su cuenta. Para un documento muy delicado, un programa instalado en un ordenador sin internet sigue siendo la opción más segura.

## Cómo le va a PageFang

PageFang funciona sin internet después de la primera visita, así que pasa la primera prueba. En la segunda, ves a la página cargar sus propias piezas y ninguna solicitud con tu documento. La página también lleva una regla que hace que el navegador rechace conexiones con cualquier otro servidor, y el [código fuente](https://github.com/felipebossolani/pagefang) es público.

No nos creas, compruébalo. Haz las dos pruebas con nosotros.
