<!--
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
-->

# Design — Vista previa en vivo

La decisión de fondo (ruta dedicada `POST` + iframe aislado sin scripts) y sus alternativas
descartadas están en [ADR-0043](../../adr/0043-live-preview-renders-through-an-authenticated-post-into-a-scriptless-iframe.md).
Este documento describe cómo se construye.

## 1. Núcleo de render compartido

`page.astro` y `page-static.astro` repiten hoy el mismo final: localizar props de bloque, resolver
SEO y pintar `<Layout>` + el bucle de `componentMap`. Se extrae a
`src/routes/PageView.astro` (junto a `BlockFallback`; `src/components/` es superficie pública del paquete):

```ts
interface Props {
  page: PageLocaleView | null;   // vista ya proyectada a un idioma (getPageLocaleViewStrict)
  locale: string;
  defaultLocale: string;
  enabledLocales: string[];
  site: SiteData;
  i18n?: PageI18n;               // alternates; la preview los omite
}
```

`page.astro` y `page-static.astro` conservan todo lo que es **suyo** (resolución de slug, root
locale redirect, redirects, caché, cookie, 404) y delegan el pintado en `PageView`. Es un refactor
sin cambio de comportamiento: la suite e2e pública existente es la red.

## 2. Ruta `POST /cms/preview`

`src/routes/preview.astro`, inyectada como `/cms/preview`, `prerender = false` (funciona igual con
`publicRendering: 'static'`). Vive **fuera** de `routes/admin/`: las páginas de admin son shells que no
pueden autenticar y no cargan datos (ADR-0037, `tests/admin-ssr-no-data-guard.test.js`); esta ruta sí
autentica y solo después lee los stores. Tampoco reescribe `process.env.ASTRO_BLOCKS_PROJECT_ROOT`
como hace `page.astro`: debe leer exactamente los stores que lee la API que la autentica.

Orden de la ruta:

1. **Método.** Solo `POST`; cualquier otro → `405`.
2. **Auth.** `getAuth(Astro.request)` — la misma función que el catchall. El editor llama con
   `fetch` y la cabecera `Authorization: Bearer`, así que no hace falta cookie ni token en el cuerpo.
   Sin auth válida → `401`, cuerpo vacío. Con el secreto JWT mal configurado `getAuth` ya devuelve
   `null`, así que también es `401`, igual que `/cms/api/*`.
3. **Cuerpo.** `Content-Type: application/json` (evita el origin-check de Astro detrás de proxy,
   CONTEXT §7) y tope de **1 MiB** → `413`. Se parsea con `parsePreviewRequest` (puro, en
   `src/utils/preview-request.ts`), que devuelve un resultado tipado o un error → `400`:

   ```ts
   type PreviewRequest =
     | { kind: 'page'; locale: string; page: PreviewPagePayload }
     | { kind: 'global-block'; locale: string; slug: string; props: Record<string, unknown>; pageId?: string };
   ```

   `PreviewPagePayload` es el mismo shape que el editor envía al guardar (`title`, `slug`,
   `blocks`, `seo`, `indexable`), con props ya proyectadas a un idioma. **No** se valida contra el
   schema: un bloque a medio rellenar es el caso normal mientras se edita. Solo se exige la forma
   (`blocks` array de `{ type: string, props: object }`).
4. **Caché.** `Astro.cache.set(false)` y `Cache-Control: no-store`.
5. **Contexto de preview.** `setPreviewContext(Astro.locals, { locale, globalBlockOverride? })`
   (`src/utils/preview-context.ts`).
6. **Render.**
   - `kind: 'page'` → `PageView` con el payload.
   - `kind: 'global-block'` → carga la página `pageId` (o la home del idioma) **de disco, en
     cualquier estado** y la pinta con `PageView`; el override viaja en `Astro.locals`.
   - Un tipo de bloque desconocido pinta `BlockFallback` (como en dev), no rompe la página.
7. **Error de render** → `500`; el editor lo trata como "mantener la última preview buena".

## 3. `GlobalBlock` lee el contexto de preview

`GlobalBlock.astro` consulta `getPreviewContext(Astro.locals)` (se propaga a todo el árbol de la
petición, incluido el `Layout` del consumidor):

- **Idioma:** si hay contexto de preview, usa su `locale` en vez de inferirlo de la URL (que en la
  preview es `/cms/preview` y daría siempre el idioma por defecto).
- **Override:** si `globalBlockOverride.slug === slug`, usa sus `props` en lugar de las guardadas.

Fuera de la preview `Astro.locals.astroBlocksPreview` no existe y el comportamiento es idéntico al
actual. El acceso va por un getter/setter tipado en `src/utils/preview-context.ts` en lugar de
ampliar el tipo global `App.Locals`: no toca tipos ambientales del consumidor y se prueba en Node.

## 4. Cliente: controlador de preview compartido

`src/routes/admin/client/live-preview.ts`, reutilizado por el editor de páginas y el de global
blocks:

```ts
createLivePreview({ frame, stage, errorBanner, buildRequest }): {
  schedule(): void;        // debounce 500 ms
  setDevice(d: 'desktop' | 'tablet' | 'mobile'): void;
  destroy(): void;
}
```

- **Petición:** `fetch('/cms/preview', { method: 'POST', headers: authHeaders(), body, signal })`
  con un `AbortController` por petición; una nueva aborta la anterior. Un `401` reutiliza el flujo
  de sesión caducada del panel.
- **Pintado:** `iframe.srcdoc = html`, con `sandbox="allow-same-origin"` (**sin** `allow-scripts`).
  Antes de sustituir guarda `scrollY` del documento del iframe y lo restaura en `load`.
- **Enlaces:** tras cada `load`, un listener `click` en captura sobre `contentDocument` hace
  `preventDefault()` en cualquier `a[href]` y en `submit` de formularios. Es posible porque el
  iframe es del mismo origen y el panel puede tocar su DOM; los scripts del iframe no corren.
- **Errores:** respuesta no-2xx o excepción de red (no `AbortError`) → muestra el aviso y conserva
  el `srcdoc` anterior. Siguiente respuesta 2xx → oculta el aviso.
- **Dispositivo:** la lógica del prototipo — ancho de render `max(1280, ancho disponible)` en
  escritorio, 768/375 fijos, `transform: scale()` para caber, `ResizeObserver` sobre el área.

Las cadenas (pestañas, dispositivos, aviso) vienen de `ct` con claves nuevas en `en.ts`/`es.ts`
(ADR-0039). Nada de HTML construido desde datos de la API: el iframe recibe el HTML del servidor tal
cual, y el resto es DOM estático del `.astro`.

## 5. Editor de páginas

- `pages.astro`: tercera pestaña **Bloques** (primera y activa al abrir), la lista de bloques se
  mueve a su panel, columna derecha = toolbar de dispositivo + área de preview + aviso.
- `page-editor.ts`: la lógica de pestañas pasa de dos casos fijos a una lista; `onChange` de
  `mountBlockForm`, las operaciones de la lista de bloques y los `input` de Información/SEO llaman a
  `preview.schedule()`. `buildRequest` reutiliza el builder del payload de guardado (se extrae de
  `submitForm` para no duplicarlo).
- CSS en `cms-admin.css`: modal del editor de páginas a casi pantalla completa, rejilla
  `minmax(360px, 1fr) minmax(0, 2fr)`, clases `cms-live-preview*`. Se revisan los duplicados de
  `.cms-page-detail-layout` en el bloque de tema (L3429-3447) y el override móvil (L4375).

## 6. Pantallas estrechas (< 768px)

La rejilla pasa a una sola capa: la preview ocupa el cuerpo del modal; la columna de edición se
convierte en un panel `position: fixed` dentro del mismo `<dialog>` (no un segundo diálogo, DESIGN
§1.8), que entra desde la derecha con una transición y se abre/cierra con un botón flotante
"Editar". Selector de dispositivo oculto (la preview ya es el móvil).

## 7. Editor de global blocks

Misma columna de preview a la derecha, con un selector "Ver en: <página>" (home por defecto; lista
de páginas del idioma activo vía `GET /cms/api/pages`). `buildRequest` envía
`kind: 'global-block'` con el `slug`, las props del formulario y el `pageId` elegido.

## Tests

- **Unit (`node --test`)**: `parsePreviewRequest` — formas válidas de ambos `kind`, `blocks` no
  array, bloque sin `type`, idioma vacío, cuerpo no objeto. Tope de tamaño.
- **e2e (Playwright, playground)** — la ruta no se puede renderizar sin Vite:
  - `POST /cms/preview` sin token → 401; `GET` → 405; con token y payload → 200, contiene el texto
    del Hero enviado (no el guardado), `Cache-Control: no-store`.
  - Página en borrador y página nueva → se previsualizan.
  - Editor: cambiar el subtítulo del Hero → el iframe lo muestra; un enlace de la preview no navega;
    payload inválido forzado → aviso y se conserva la preview anterior.
  - Global block: cambiar el CTA → aparece en la cabecera de la página elegida; idioma no por
    defecto → el global block sale en ese idioma.
  - Regresión: la ruta pública pinta igual tras extraer `PageView` (suite pública existente).
