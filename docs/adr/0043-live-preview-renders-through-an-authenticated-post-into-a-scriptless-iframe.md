<!--
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
-->

# 0043 — Live preview renders through an authenticated POST into a scriptless iframe

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Mar Manzano
- **Source:** docs/changes/live-preview

## Context

The page and global-block editors gain a live preview: the consumer's real `Layout`, block
components and global blocks, rendered from the editor's **unsaved** state, refreshed as the user
types. Three constraints shape how that HTML is produced and shown:

- **Rendering needs the Vite graph.** Consumer components are only reachable through the
  `astro-blocks-runtime` alias, which the precompiled `/cms/api/*` catchall cannot import
  (ADR-0009). The preview cannot be an API endpoint; it has to be an injected `.astro` route.
- **The panel authenticates by header only.** The session token lives in `sessionStorage` and
  travels as `Authorization`; a page navigation carries no credential (ADR-0037). An
  `<iframe src="/cms/preview?…">` would reach the server unauthenticated, and putting the token in
  the URL would leak it into logs and history.
- **The preview shares the panel's origin.** Whatever document the iframe holds, if it is
  same-origin *and* runs scripts, those scripts can read the panel's `sessionStorage` token and
  reach `window.parent`. Block content can carry consumer-rendered HTML (`set:html`) authored by a
  lower-privileged user, so an owner previewing it would hand their token to it.

Alternatives considered:

- **Reuse the public `[...slug]` route with a preview POST.** Keeps `Astro.url` faithful, but adds
  an authenticated write-shaped path to the public, cached route, and does not exist at all under
  `publicRendering: 'static'`, where that route is prerendered.
- **`sandbox="allow-scripts"` (opaque origin).** Scripts run without access to the panel, but every
  CORS-mode subresource from the site's own origin fails — web fonts in particular — so the preview
  visibly diverges from the live site, which defeats its purpose.
- **`sandbox="allow-scripts allow-same-origin"`.** Fully faithful, and equivalent to no sandbox: it
  exposes the token as described above.
- **Short-lived preview tokens in the URL.** Solves navigation auth, but introduces a second
  credential type with its own issuance, expiry and revocation — out of proportion for an
  in-editor view, and a separate decision if shareable preview links are ever wanted.

## Decision

- The preview is a dedicated SSR route, **`POST /cms/preview`**, injected like every admin route and
  therefore independent of `publicRendering`. It authenticates with the same `getAuth` as the API,
  receives the unsaved state as JSON, never caches, never persists.
- The editor calls it with `fetch` and the bearer header, and writes the returned HTML into
  **`iframe.srcdoc` with `sandbox="allow-same-origin"` and without `allow-scripts`**. Styles, fonts
  and images load as on the live site; no script in the previewed document runs. The panel, being
  same-origin, manipulates the iframe's DOM itself (disabling links, keeping scroll).
- Request-scoped preview context (locale, global-block override) travels in `Astro.locals`, which
  reaches every component of the render — including `<GlobalBlock>` inside the consumer's `Layout` —
  without changing any public component's props.

## Consequences

- The previewed page does not execute the site's client-side JavaScript: interactive components
  show their server-rendered initial state. This is a documented limitation, accepted in exchange
  for never exposing the panel session to previewed content.
- `Astro.url` inside the preview is `/cms/preview`. AstroBlocks' own components read the locale from
  the preview context instead of the URL; consumer code that inspects `Astro.url` (e.g. active-menu
  highlighting) sees the preview URL. Documented for consumers.
- The render core shared by the public routes and the preview is extracted into one component, so
  the preview cannot drift from what the public route paints.
- Shareable preview links remain unsupported; adding them requires its own credential design and a
  new ADR.
