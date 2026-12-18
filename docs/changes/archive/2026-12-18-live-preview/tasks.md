<!--
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
-->

# tasks — live-preview

`proposal.md` · `design.md` · `spec-delta.md` · [ADR-0043](../../adr/0043-live-preview-renders-through-an-authenticated-post-into-a-scriptless-iframe.md)

Un único PR desde la rama `mm/live-preview`, organizado en cuatro partes. Cada parte se cierra con
commits propios, de modo que el PR se puede revisar commit a commit. **Cada commit deja el árbol
verde**: `npm run typecheck`, `npm test` y `npm run check` pasan antes de commitear; los slices con
e2e además `npm run e2e -- <spec>`. Disciplina TDD: test que falla → mínimo código → refactor →
commit. Commits en inglés, Conventional Commits, sin footers de atribución.

El fix de Windows (`fix(scripts): run npm and tsc through node to avoid spawn EINVAL on Windows`)
va incluido en la misma rama, como primer commit. Pendiente fuera del PR: issue en upstream
proponiendo la funcionalidad.

---

## Parte 1 — Ruta de render `POST /cms/preview`

### Slice 1 — Artefactos del cambio

- [x] **T1.1 — Descartar el prototipo.** `git checkout src/routes/admin/pages.astro` y borrar
      `src/routes/admin/client/preview-prototype.ts`.

      **Verificación:** `git status` — solo quedan los ficheros de `docs/`.

- [x] **T1.2 — Commit de la propuesta.** `docs/changes/live-preview/` (los cuatro ficheros),
      `docs/adr/0043-…md`, `docs/DECISIONS.md`.

      `docs(changes): propose a live preview for the page and global-block editors`

      **Verificación:** `npm run adr:check` en sync; `npm run check` pasa.

### Slice 2 — Parseo del cuerpo: `parsePreviewRequest`

`feat(preview): parse and bound the preview request body`

- [x] **T2.1 — Test primero (rojo).** `tests/preview-request.test.js`, tabla de `design.md` § *Tests*:
      `kind: 'page'` y `kind: 'global-block'` válidos → resultado tipado; `blocks` no array, bloque
      sin `type` o con `props` no objeto, `locale` vacío, `kind` desconocido, cuerpo no objeto →
      error; `pageId` opcional.

      **Verificación:** `npm test` falla porque `dist/utils/preview-request.js` no existe.

- [x] **T2.2 — Implementar (verde).** `src/utils/preview-request.ts` con los tipos
      `PreviewRequest`, `PreviewPagePayload` y la constante `PREVIEW_MAX_BODY_BYTES = 1 MiB`. Sin
      validación contra schema (spec R4).

      **Verificación:** `npm test` verde. Spot-check de mutación: aceptar `blocks` no array hace
      fallar el test.

### Slice 3 — Extraer el núcleo de render: `PageView.astro`

`refactor(render): extract the shared page render core into PageView`

- [x] **T3.1 — Red de seguridad.** Antes de tocar nada: `npm run build:playground` y guardar el HTML
      de `/`, `/contacto` y la home en `en` servidos por el build (`node dist/server/entry.mjs` +
      `curl`) en el scratchpad.

- [x] **T3.2 — Extraer.** `src/routes/PageView.astro` (props de `design.md` §1). `page.astro` y
      `page-static.astro` delegan en él y conservan su lógica propia (slug, redirects, caché,
      cookie, 404). Copiar el `.astro` nuevo en `scripts/build.mjs` si el copy step no cubre
      `components/` ya.

      **Verificación:** mismo HTML que T3.1 (diff vacío salvo hashes de assets); `npm test` y
      `npm run e2e` verdes.

### Slice 4 — La ruta para `kind: 'page'`

`feat(preview): render unsaved pages through an authenticated POST /cms/preview`

- [x] **T4.1 — e2e primero (rojo).** `e2e/preview-route.spec.ts`: `GET` → 405; `POST` sin token →
      401 sin cuerpo; cuerpo de más de 1 MiB → 413; forma inválida → 400; con token y un Hero con
      subtítulo inédito → 200, el HTML contiene ese subtítulo, `Cache-Control: no-store`, sin
      `Set-Cookie: astroblocks-locale`; página en borrador y página sin `id` → 200; bloque de tipo
      desconocido → 200 con fallback; `pages.json` sin cambios tras la petición (R6).

      **Verificación:** el spec falla con 404 (la ruta no existe).

- [x] **T4.2 — Implementar (verde).** `src/routes/preview.astro` (orden de `design.md` §2), `src/utils/preview-context.ts`,
      `injectRoute({ pattern: '/cms/preview', … })` en `src/plugin/index.ts`. `PageView` gana `showUnknownBlocks`.

      **Verificación:** e2e verde; `tests/admin-routes-prerender.test.js` cubre la ruta nueva
      (añadirla a su lista si es explícita).

### Slice 5 — Global blocks en la preview

`feat(preview): preview a global block on a real page via request-scoped overrides`

- [x] **T5.1 — e2e primero (rojo).** En `e2e/preview-route.spec.ts`: `kind: 'global-block'` con
      `header-cta` → la cabecera de la home muestra las props enviadas, `footer-extra` las guardadas;
      `pageId` de un borrador → se pinta; `locale: 'en'` → los global blocks salen en inglés.

- [x] **T5.2 — Implementar (verde).** `GlobalBlock.astro` lee `getPreviewContext(Astro.locals)`
      (idioma y override, `design.md` §3); la ruta resuelve la página por `pageId` o la home del
      idioma en cualquier estado.

      **Verificación:** e2e verde; la suite pública sin cambios (el contexto no existe fuera de la
      preview).

---

## Parte 2 — Editor de páginas con preview

### Slice 6 — Controlador de preview

`feat(admin): add a shared live-preview controller`

- [x] **T6.1 — Implementar.** `src/routes/admin/client/live-preview.ts` (`design.md` §4): debounce
      de 500 ms, `AbortController`, `srcdoc`, `sandbox="allow-same-origin"`, scroll conservado,
      enlaces y formularios bloqueados, aviso de error, dispositivos. Claves nuevas de `ct` en
      `src/routes/admin/i18n/en.ts` y `es.ts`.

      **Verificación:** `npm run typecheck`; `tests/html-escape-guard.test.js` verde (no hay sinks
      con datos de la API).

### Slice 7 — Integración en el editor de páginas

`feat(admin): show a live preview beside the page editor`

- [x] **T7.1 — e2e primero (rojo).** `e2e/page-editor-preview.spec.ts`: abrir *Inicio* → pestaña
      Bloques activa y preview con el Hero; cambiar el subtítulo → el iframe lo muestra; pulsar un
      enlace del iframe → no navega; forzar un 500 (ruta interceptada) → aviso y se conserva la
      preview; selector Tablet → el iframe mide 768px.

- [x] **T7.2 — Implementar (verde).** `pages.astro` (pestaña Bloques, columna de preview),
      `page-editor.ts` (pestañas como lista; extraer el builder del payload de `submitForm`;
      `schedule()` en `onChange`, operaciones de bloques e inputs de Información/SEO),
      `cms-admin.css` (modal casi a pantalla completa, rejilla ⅓/⅔, `cms-live-preview*`; revisar los
      duplicados del bloque de tema y el override móvil).

      **Verificación:** e2e verde; `e2e/admin-flow.spec.ts` y `admin-i18n-es.spec.ts` verdes (los
      flujos de guardar/publicar no cambian).

### Slice 8 — Documentación de consumidor

`docs(readme): document the live preview and its limitations`

- [x] **T8.1** `README.md` (característica + limitaciones de spec R9) y `AGENTS.consumer.md` si el
      checklist de `CONTRIBUTING.md` lo pide (nueva ruta inyectada → sí). Muestra en el playground:
      la existente cubre el caso (Hero + Content List + global blocks); confirmar con el revisor si
      ADR-0006 exige algo más.

---

## Parte 3 — Pantallas estrechas

`feat(admin): full-screen preview with a slide-in editor on narrow screens`

- [x] **T9.1 — e2e primero (rojo).** En `e2e/page-editor-preview.spec.ts`, viewport 390×844: la
      preview ocupa el cuerpo del modal, el editor está oculto, el botón "Editar" lo abre y lo
      cierra, el selector de dispositivo no se ve.
- [x] **T9.2 — Implementar (verde).** CSS por debajo de 768px y el toggle en `pages.astro` /
      `page-editor.ts` (`design.md` §6), dentro del mismo `<dialog>`.

---

## Parte 4 — Preview en el editor de global blocks

`feat(admin): live preview in the global-block editor`

- [x] **T10.1 — e2e primero (rojo).** `e2e/global-block-preview.spec.ts`: editar `header-cta` → la
      cabecera de la home en la preview lo refleja; "Ver en" otra página → cambia la página;
      el guardado no se ve afectado.
- [x] **T10.2 — Implementar (verde).** Columna de preview y selector de página en el editor de
      global blocks, reutilizando `live-preview.ts` con `kind: 'global-block'`.

---

## Cierre (tras el merge del PR)

- [x] **Archive.** `spec-delta.md` → `docs/specs/live-preview.md`; ADR-0043 a `Status: Accepted`;
      mover `docs/changes/live-preview/` a `docs/changes/archive/<fecha>-live-preview/`.
