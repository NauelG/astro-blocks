/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

// Request-scoped context of a live-preview render (ADR-0043). The preview route writes it into
// `Astro.locals`, which every component of that render shares — including <GlobalBlock> inside the
// consumer's Layout — so the preview can steer them without changing any public component's props.
// Outside a preview the key is absent and every reader behaves exactly as before.

const PREVIEW_CONTEXT_KEY = 'astroBlocksPreview';

/** An unsaved global block that replaces the stored one for the duration of a preview render. */
export interface GlobalBlockOverride {
  slug: string;
  props: Record<string, unknown>;
}

export interface PreviewContext {
  /** The content locale being previewed; the preview URL (`/cms/preview`) carries none. */
  locale: string;
  globalBlockOverride?: GlobalBlockOverride;
}

/**
 * Marks the current request as a preview render.
 *
 * @param locals - The request's `Astro.locals`.
 * @param context - The preview context to expose to the render tree.
 * @returns Nothing.
 */
export function setPreviewContext(locals: object, context: PreviewContext): void {
  (locals as Record<string, unknown>)[PREVIEW_CONTEXT_KEY] = context;
}

/**
 * Reads the preview context of the current request.
 *
 * @param locals - The request's `Astro.locals`.
 * @returns The preview context, or `null` when the request is not a preview render.
 */
export function getPreviewContext(locals: object): PreviewContext | null {
  const value = (locals as Record<string, unknown>)[PREVIEW_CONTEXT_KEY];
  if (typeof value !== 'object' || value === null) return null;
  const context = value as Partial<PreviewContext>;
  return typeof context.locale === 'string' ? (context as PreviewContext) : null;
}
