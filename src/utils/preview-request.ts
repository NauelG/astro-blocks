/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import type { BlockInstance, SeoData } from '../types/index.js';

/** Largest preview request body the `/cms/preview` route reads, in bytes (spec live-preview R4). */
export const PREVIEW_MAX_BODY_BYTES = 1024 * 1024;

/** The unsaved page state the page editor sends, already projected to one locale. */
export interface PreviewPagePayload {
  title: string;
  slug: string;
  indexable: boolean;
  seo: SeoData;
  blocks: BlockInstance[];
}

/** A page preview: render the given payload as the page. */
export interface PagePreviewRequest {
  kind: 'page';
  locale: string;
  page: PreviewPagePayload;
}

/** A global-block preview: render a stored page with one global block replaced by unsaved props. */
export interface GlobalBlockPreviewRequest {
  kind: 'global-block';
  locale: string;
  slug: string;
  props: Record<string, unknown>;
  pageId?: string;
}

export type PreviewRequest = PagePreviewRequest | GlobalBlockPreviewRequest;

export type PreviewParseResult =
  | { ok: true; request: PreviewRequest }
  | { ok: false; error: string };

type Fields<T> = { ok: true; value: T } | { ok: false; error: string };

const SEO_STRING_KEYS = ['title', 'description', 'canonical', 'image'] as const;

/**
 * Tells whether a value is a plain JSON object (not null, not an array).
 *
 * @param value - Any parsed JSON value.
 * @returns `true` when the value is a non-array object.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Tells whether a value is a string with at least one non-whitespace character.
 *
 * @param value - Any parsed JSON value.
 * @returns `true` for a non-blank string.
 */
function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Checks the shape of a block list. Props are NOT validated against the block schema: a
 * half-filled block is the normal state of a page while it is being edited (spec R4).
 *
 * @param value - The `blocks` value of the payload.
 * @returns The blocks, or the reason they were rejected.
 */
function parseBlocks(value: unknown): Fields<BlockInstance[]> {
  if (!Array.isArray(value)) return { ok: false, error: 'page.blocks must be an array' };
  for (const [index, block] of value.entries()) {
    if (!isPlainObject(block) || !isNonBlankString(block.type)) {
      return { ok: false, error: `page.blocks[${index}].type must be a non-empty string` };
    }
    if (!isPlainObject(block.props)) {
      return { ok: false, error: `page.blocks[${index}].props must be an object` };
    }
  }
  return { ok: true, value: value as BlockInstance[] };
}

/**
 * Keeps the SEO values of the expected type and drops the rest: a stray value must not blank
 * the whole preview while the user is typing.
 *
 * @param value - The `seo` value of the payload.
 * @returns The SEO data with only well-typed fields.
 */
function parseSeo(value: unknown): SeoData {
  if (!isPlainObject(value)) return {};
  const seo: SeoData = {};
  for (const key of SEO_STRING_KEYS) {
    if (typeof value[key] === 'string') seo[key] = value[key];
  }
  if (typeof value.nofollow === 'boolean') seo.nofollow = value.nofollow;
  return seo;
}

/**
 * Parses the `page` member of a page preview, defaulting what a brand-new page has not set yet.
 *
 * @param value - The `page` value of the payload.
 * @returns The page payload, or the reason it was rejected.
 */
function parsePagePayload(value: unknown): Fields<PreviewPagePayload> {
  if (!isPlainObject(value)) return { ok: false, error: 'page must be an object' };
  if (value.title !== undefined && typeof value.title !== 'string') {
    return { ok: false, error: 'page.title must be a string' };
  }
  if (value.slug !== undefined && typeof value.slug !== 'string') {
    return { ok: false, error: 'page.slug must be a string' };
  }
  const blocks = parseBlocks(value.blocks);
  if (!blocks.ok) return blocks;
  return {
    ok: true,
    value: {
      title: value.title ?? '',
      slug: value.slug || '/',
      indexable: typeof value.indexable === 'boolean' ? value.indexable : true,
      seo: parseSeo(value.seo),
      blocks: blocks.value,
    },
  };
}

/**
 * Parses the fields of a global-block preview.
 *
 * @param body - The request body, already known to be an object.
 * @param locale - The validated locale.
 * @returns The global-block request, or the reason it was rejected.
 */
function parseGlobalBlockRequest(
  body: Record<string, unknown>,
  locale: string,
): PreviewParseResult {
  if (!isNonBlankString(body.slug)) return { ok: false, error: 'slug must be a non-empty string' };
  if (!isPlainObject(body.props)) return { ok: false, error: 'props must be an object' };
  if (body.pageId !== undefined && typeof body.pageId !== 'string') {
    return { ok: false, error: 'pageId must be a string' };
  }
  const request: GlobalBlockPreviewRequest = {
    kind: 'global-block',
    locale,
    slug: body.slug,
    props: body.props,
  };
  if (body.pageId !== undefined) request.pageId = body.pageId;
  return { ok: true, request };
}

/**
 * Parses and shape-checks the JSON body of a `POST /cms/preview` request.
 *
 * @param body - The parsed JSON body.
 * @returns The typed preview request, or an error message suitable for a `400` response.
 */
export function parsePreviewRequest(body: unknown): PreviewParseResult {
  if (!isPlainObject(body)) return { ok: false, error: 'body must be a JSON object' };
  if (!isNonBlankString(body.locale))
    return { ok: false, error: 'locale must be a non-empty string' };
  const locale = body.locale.trim();

  if (body.kind === 'page') {
    const page = parsePagePayload(body.page);
    return page.ok ? { ok: true, request: { kind: 'page', locale, page: page.value } } : page;
  }
  if (body.kind === 'global-block') return parseGlobalBlockRequest(body, locale);
  return { ok: false, error: "kind must be 'page' or 'global-block'" };
}
