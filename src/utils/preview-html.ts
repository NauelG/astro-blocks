/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

/** Makes every link and form target a new browsing context, which the preview sandbox forbids. */
const INERT_BASE = '<base target="_blank">';

const HEAD_OPEN_TAG = /<head(?:\s[^>]*)?>/i;

/**
 * Makes the links and forms of a preview document inert from its first byte (spec live-preview
 * R13). The preview iframe's sandbox has no `allow-popups`, so once the default target is
 * `_blank` the browser refuses to follow a link or submit a form — even while the document is
 * still loading, before the panel can attach any listener to it.
 *
 * The element goes first in `<head>`: the first `<base>` with a `target` sets the default, so it
 * also wins over a `<base>` the site declares. A link that names its own target (`_self`) is not
 * covered here; the panel's click listener catches it once the document has loaded.
 *
 * @param html - The rendered page, as `POST /cms/preview` returned it.
 * @returns The same page with the inert `<base>` element.
 */
export function withInertNavigation(html: string): string {
  const head = HEAD_OPEN_TAG.exec(html);
  if (!head) return `${INERT_BASE}${html}`;
  const end = head.index + head[0].length;
  return `${html.slice(0, end)}${INERT_BASE}${html.slice(end)}`;
}
