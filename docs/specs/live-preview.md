<!--
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
-->

# Spec — Live preview

> Living specification. Describes the live preview of the page and global-block editors. Changed via
> the cycle's `spec-delta.md` mechanism (see `AGENTS.md`). History: inaugurated by change
> `live-preview` (#194).

## Capability

The page and global-block editors render the unsaved state through the consumer's real layout, block
components and global blocks, on the server, inside a scriptless iframe.

## Requirements

- **R1 — Fidelidad.** La preview se renderiza con el `Layout`, los componentes de bloque y los global
  blocks reales del consumidor. Las únicas desviaciones permitidas respecto a la web pública son las
  de R9.
- **R2 — Ruta.** `POST /cms/preview` es SSR (`prerender = false`) bajo cualquier `publicRendering`.
  Otro método → `405`.
- **R3 — Auth.** Exige la misma credencial que `/cms/api/*` (cabecera `Authorization`/`x-cms-token`,
  validada con `tokenVersion`). Sin ella, o con el secreto JWT mal configurado, → `401` sin cuerpo.
- **R4 — Entrada.** Cuerpo JSON (`Content-Type: application/json`) de como mucho 1 MiB (si no,
  `413`). Forma inválida → `400`. Las props de bloque **no** se validan contra el schema; un tipo de
  bloque desconocido se pinta como fallback sin romper la página.
- **R5 — Sin caché.** La respuesta nunca se cachea (`Cache-Control: no-store`, caché de ruta
  desactivada) y no escribe la cookie de locale preference.
- **R6 — Sin persistencia.** Previsualizar no modifica ningún store.
- **R7 — Página.** `kind: 'page'` pinta el payload recibido, sea cual sea el estado (borrador,
  publicada o inexistente) de la página guardada.
- **R8 — Global block.** `kind: 'global-block'` pinta la página indicada (o la home del idioma) en
  cualquier estado, con el global block `slug` sustituido por las props recibidas en todas sus
  apariciones. Los demás global blocks usan sus valores guardados. El idioma de todos los global
  blocks es el de la petición.
- **R9 — Limitaciones.** En la preview no se ejecuta JavaScript del sitio, y `Astro.url` es la URL de
  la preview.


- **R10 — Layout.** Escritorio: columna de edición con pestañas Bloques (activa al abrir) /
  Información / SEO, y preview a la derecha. Por debajo de 768px: preview a pantalla completa y
  edición en un panel lateral que se abre con un botón.
- **R11 — Refresco.** Todo cambio en el editor reprograma la preview a 500 ms. Una petición nueva
  cancela la que esté en curso. La preview refleja el idioma de contenido activo.
- **R12 — Dispositivos.** Escritorio (ancho de la columna, mínimo 1280px, escalado), Tablet (768px) y
  Móvil (375px). No se ofrece por debajo de 768px.
- **R13 — Interacción.** Los enlaces y formularios de la preview no navegan ni envían.
- **R14 — Errores.** Un render fallido mantiene la última preview correcta y muestra un aviso, que
  desaparece en el siguiente render correcto.
- **R15 — Global blocks.** Su editor tiene la misma preview, sobre una página elegible (home por
  defecto).
