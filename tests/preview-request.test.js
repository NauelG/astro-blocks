/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { PREVIEW_MAX_BODY_BYTES, parsePreviewRequest } from '../dist/utils/preview-request.js';

const heroBlock = { type: 'hero', props: { title: 'Hola', subtitle: 'Sin guardar' } };

test('PREVIEW_MAX_BODY_BYTES is 1 MiB', () => {
  assert.equal(PREVIEW_MAX_BODY_BYTES, 1024 * 1024);
});

test('parsePreviewRequest accepts a page preview and keeps its blocks untouched', () => {
  const result = parsePreviewRequest({
    kind: 'page',
    locale: 'es',
    page: {
      title: 'Inicio',
      slug: '/',
      indexable: false,
      seo: { title: 'SEO', description: 'Desc', nofollow: true },
      blocks: [heroBlock],
    },
  });

  assert.deepEqual(result, {
    ok: true,
    request: {
      kind: 'page',
      locale: 'es',
      page: {
        title: 'Inicio',
        slug: '/',
        indexable: false,
        seo: { title: 'SEO', description: 'Desc', nofollow: true },
        blocks: [heroBlock],
      },
    },
  });
});

test('parsePreviewRequest defaults the optional page fields of a brand-new page', () => {
  const result = parsePreviewRequest({ kind: 'page', locale: 'en', page: { blocks: [] } });

  assert.deepEqual(result, {
    ok: true,
    request: {
      kind: 'page',
      locale: 'en',
      page: { title: '', slug: '/', indexable: true, seo: {}, blocks: [] },
    },
  });
});

test('parsePreviewRequest does not validate block props against a schema', () => {
  const halfFilled = { type: 'hero', props: { title: '' } };
  const unknownType = { type: 'not-registered', props: {} };

  const result = parsePreviewRequest({
    kind: 'page',
    locale: 'es',
    page: { blocks: [halfFilled, unknownType] },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.request.page.blocks, [halfFilled, unknownType]);
});

test('parsePreviewRequest drops SEO values of the wrong type instead of rejecting the preview', () => {
  const result = parsePreviewRequest({
    kind: 'page',
    locale: 'es',
    page: { blocks: [], seo: { title: 42, canonical: '/x', nofollow: 'yes' } },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.request.page.seo, { canonical: '/x' });
});

test('parsePreviewRequest accepts a global-block preview with and without a page', () => {
  assert.deepEqual(
    parsePreviewRequest({
      kind: 'global-block',
      locale: 'es',
      slug: 'header-cta',
      props: { label: 'CTA' },
    }),
    {
      ok: true,
      request: { kind: 'global-block', locale: 'es', slug: 'header-cta', props: { label: 'CTA' } },
    },
  );
  assert.deepEqual(
    parsePreviewRequest({
      kind: 'global-block',
      locale: 'es',
      slug: 'header-cta',
      props: {},
      pageId: 'p1',
    }),
    {
      ok: true,
      request: { kind: 'global-block', locale: 'es', slug: 'header-cta', props: {}, pageId: 'p1' },
    },
  );
});

test('parsePreviewRequest rejects malformed bodies', () => {
  const invalid = [
    ['body is not an object', null],
    ['body is an array', []],
    ['unknown kind', { kind: 'menu', locale: 'es' }],
    ['missing locale', { kind: 'page', page: { blocks: [] } }],
    ['blank locale', { kind: 'page', locale: '  ', page: { blocks: [] } }],
    ['page is missing', { kind: 'page', locale: 'es' }],
    ['blocks is not an array', { kind: 'page', locale: 'es', page: { blocks: {} } }],
    ['block without type', { kind: 'page', locale: 'es', page: { blocks: [{ props: {} }] } }],
    [
      'block with empty type',
      { kind: 'page', locale: 'es', page: { blocks: [{ type: '', props: {} }] } },
    ],
    [
      'block props not an object',
      { kind: 'page', locale: 'es', page: { blocks: [{ type: 'hero', props: [] }] } },
    ],
    ['title not a string', { kind: 'page', locale: 'es', page: { title: 1, blocks: [] } }],
    ['global block without slug', { kind: 'global-block', locale: 'es', props: {} }],
    [
      'global block props not an object',
      { kind: 'global-block', locale: 'es', slug: 'x', props: 'nope' },
    ],
    [
      'global block pageId not a string',
      { kind: 'global-block', locale: 'es', slug: 'x', props: {}, pageId: 3 },
    ],
  ];

  for (const [label, body] of invalid) {
    const result = parsePreviewRequest(body);
    assert.equal(result.ok, false, `${label} should be rejected`);
    assert.equal(typeof result.error, 'string', `${label} should explain why`);
  }
});
