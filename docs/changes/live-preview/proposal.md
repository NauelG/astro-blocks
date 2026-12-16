<!--
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
-->

# Proposal — Vista previa en vivo en los editores

_Grilled 2026-12-15 con prototipo de layout. Seguimiento: issue en upstream pendiente de abrir._

## El problema

Hoy el editor de páginas es un formulario: a la izquierda Información/SEO, a la derecha la lista de
bloques, cada uno con sus campos. Quien edita no ve el resultado hasta que guarda, publica y abre la
web en otra pestaña — y un borrador no se puede ver en absoluto, porque la ruta pública solo sirve
páginas publicadas. Para un CMS orientado a gente no técnica es la principal barrera de uso.

Lo mismo pasa con los **global blocks** (cabecera, pie, CTA): se editan en un formulario aislado y
no hay forma de ver cómo quedan en la web hasta guardarlos, momento en que ya afectan a todas las
páginas.

## Principio rector

**La preview muestra lo que verá el visitante.** Se renderiza con el `Layout` y los componentes de
bloque reales del consumidor, sus estilos y sus global blocks — no una aproximación del panel. Toda
desviación respecto a la web final es una limitación documentada, no una elección de diseño.

## Reglas acordadas

1. **Layout del editor de páginas (escritorio).** El modal ocupa casi toda la ventana. Columna
   izquierda (⅓, mínimo 360px) con pestañas **Bloques** (activa al abrir) / **Información** /
   **SEO**; columna derecha (⅔) con la preview.
2. **Refresco automático.** La preview se actualiza ~500 ms después del último cambio (cualquier
   campo, añadir/borrar/duplicar/reordenar bloques, título, SEO). Una petición en curso se cancela
   si llega un cambio nuevo. No hay botón de refresco.
3. **Contenido sin guardar.** La preview renderiza el estado del editor, no lo guardado: funciona
   con borradores y con páginas nuevas que aún no existen.
4. **Idioma.** La preview usa el idioma de contenido activo del editor.
5. **Selector de dispositivo.** Escritorio (ancho de la columna, mínimo 1280px, escalado para caber),
   Tablet (768px) y Móvil (375px), estos dos a ancho fijo y centrados.
6. **Los enlaces no navegan.** Pulsar un enlace dentro de la preview no hace nada.
7. **Errores.** Si el render falla, se mantiene la última preview correcta y se muestra un aviso
   discreto encima. Al primer render correcto el aviso desaparece.
8. **Pantallas estrechas (< 768px).** La preview ocupa toda la pantalla y el editor es un panel que
   entra desde la derecha, abierto/cerrado con un botón. El selector de dispositivo se oculta.
9. **Global blocks.** Su editor también tiene preview: muestra una **página real** (la home por
   defecto, con selector de página) con el global block sustituido por la versión sin guardar.
   Nunca el bloque suelto.

## Limitaciones conocidas

Desviaciones inevitables respecto a la web final, que se documentan al consumidor:

- **JavaScript del sitio no se ejecuta en la preview.** Los estilos, fuentes e imágenes sí. Un
  carrusel o una isla interactiva se ve en su estado inicial renderizado en servidor. Es el precio
  de no exponer la sesión del panel a scripts del sitio (ver ADR-0043).
- **`Astro.url` es la URL de la preview, no la de la página.** Un `Layout` que marque el enlace de
  menú activo comparando `Astro.url` no lo marcará. AstroBlocks resuelve su propio idioma sin
  depender de la URL (ver diseño), pero el código del consumidor que la lea verá `/cms/preview`.

## Non-goals

- **Clic en un bloque de la preview → abrirlo en el editor.** Segunda fase.
- **URL de preview compartible** (enviar a un cliente un enlace a un borrador). Requiere tokens de
  preview con caducidad; es otra capacidad con su propio ciclo.
- **Preview en otras pantallas** (menús, ajustes del sitio).
- **Botón de plegar la preview** en escritorio.

## Entregables (un único PR desde `mm/live-preview`)

1. **Ruta de render** `POST /cms/preview` (SSR, autenticada, sin caché) + extracción del núcleo de
   render de `page.astro` a un componente compartido + ADR-0043 + tests.
2. **Editor de páginas**: layout con pestañas, preview en vivo, selector de dispositivo, enlaces
   desactivados, aviso de error. Muestra en el playground.
3. **Pantallas estrechas**: preview a pantalla completa con el editor como panel lateral.
4. **Editor de global blocks**: preview sobre una página real con el bloque sustituido.

Además, incluido en el mismo PR como primer commit: el fix de `spawn EINVAL` en Windows, que es lo
que permite levantar el playground en Windows.
