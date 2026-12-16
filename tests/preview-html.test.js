/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { withInertNavigation } from '../dist/utils/preview-html.js';

const BASE = '<base target="_blank">';

test('withInertNavigation puts the base element first inside <head>', () => {
  assert.equal(
    withInertNavigation('<!doctype html><html><head><title>x</title></head><body></body></html>'),
    `<!doctype html><html><head>${BASE}<title>x</title></head><body></body></html>`,
  );
});

test('withInertNavigation handles a <head> with attributes, in any case', () => {
  assert.equal(
    withInertNavigation('<html><HEAD data-x="1"><meta charset="utf-8"></HEAD></html>'),
    `<html><HEAD data-x="1">${BASE}<meta charset="utf-8"></HEAD></html>`,
  );
});

test('withInertNavigation does not mistake <header> for <head>', () => {
  assert.equal(
    withInertNavigation('<body><header>Site</header></body>'),
    `${BASE}<body><header>Site</header></body>`,
  );
});

test('withInertNavigation precedes a base the site declares, so its target wins', () => {
  const html = withInertNavigation('<head><base href="/" target="_self"></head>');
  assert.ok(html.indexOf(BASE) < html.indexOf('<base href="/"'));
});
