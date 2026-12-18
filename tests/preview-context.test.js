/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { getPreviewContext, setPreviewContext } from '../dist/utils/preview-context.js';

test('getPreviewContext is null outside a preview render', () => {
  assert.equal(getPreviewContext({}), null);
});

test('setPreviewContext makes the context readable from the same locals', () => {
  const locals = {};
  const context = {
    locale: 'en',
    globalBlockOverride: { slug: 'header-cta', props: { label: 'CTA' } },
  };

  setPreviewContext(locals, context);

  assert.deepEqual(getPreviewContext(locals), context);
});

test('getPreviewContext ignores a foreign value under its key', () => {
  assert.equal(getPreviewContext({ astroBlocksPreview: 'not-a-context' }), null);
  assert.equal(getPreviewContext({ astroBlocksPreview: { locale: 42 } }), null);
});
