/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

/**
 * `POST /cms/preview` — the live-preview render route (spec live-preview R2–R7, ADR-0043).
 *
 * The route renders the editor's UNSAVED state with the consumer's real Layout and blocks, so it
 * can only be exercised against a real build of the playground: node:test cannot load the
 * `astro-blocks-runtime` alias.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';
import { test, expect } from './fixtures/coverage';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const E2E_DATA_DIR = path.join(__dirname, '..', '.e2e-data', 'data');

const TEST_EMAIL = 'owner@example.com';
const TEST_PASSWORD = 'password123';

/**
 * Logs in through the API (the first login on a fresh store creates the owner) and returns the
 * bearer token.
 *
 * @param request - Playwright's API request context.
 * @returns The session token.
 */
async function getToken(request: APIRequestContext): Promise<string> {
  const response = await request.post('/cms/api/auth/login', {
    headers: { 'Content-Type': 'application/json' },
    data: { email: TEST_EMAIL, password: TEST_PASSWORD },
  });
  expect(
    response.ok(),
    `login must succeed: ${response.status()} ${await response.text()}`,
  ).toBeTruthy();
  const body = (await response.json()) as { token: string };
  return body.token;
}

/**
 * Builds a page-preview body with a single Hero block.
 *
 * @param subtitle - The Hero subtitle, used as the marker to find in the rendered HTML.
 * @returns The JSON body for `POST /cms/preview`.
 */
function heroPreview(subtitle: string): Record<string, unknown> {
  return {
    kind: 'page',
    locale: 'es',
    page: {
      title: 'Preview test',
      slug: '/preview-test',
      blocks: [{ type: 'Hero', props: { title: 'Preview title', subtitle } }],
    },
  };
}

/**
 * Snapshot of the page store, to prove a preview writes nothing (R6).
 *
 * @returns The raw `pages.json`, or `null` when the store has no pages file yet.
 */
function readPagesStore(): string | null {
  const file = path.join(E2E_DATA_DIR, 'pages.json');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null;
}

test.describe('POST /cms/preview', () => {
  test('refuses any other method', async ({ request }) => {
    const response = await request.get('/cms/preview');
    expect(response.status()).toBe(405);
  });

  test('refuses an unauthenticated request without leaking a render', async ({ request }) => {
    const response = await request.post('/cms/preview', {
      headers: { 'Content-Type': 'application/json' },
      data: heroPreview('unauthenticated-marker'),
    });
    expect(response.status()).toBe(401);
    expect(await response.text()).toBe('');
  });

  test('rejects an oversized body and a malformed body', async ({ request }) => {
    const token = await getToken(request);
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const oversized = await request.post('/cms/preview', {
      headers,
      data: heroPreview('x'.repeat(1024 * 1024 + 1)),
    });
    expect(oversized.status()).toBe(413);

    const malformed = await request.post('/cms/preview', {
      headers,
      data: { kind: 'page', locale: 'es', page: { blocks: 'not-an-array' } },
    });
    expect(malformed.status()).toBe(400);
  });

  test('renders the unsaved payload through the real Layout, uncached and without side effects', async ({
    request,
  }) => {
    const token = await getToken(request);
    const before = readPagesStore();

    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: heroPreview('unsaved-subtitle-marker'),
    });

    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('unsaved-subtitle-marker');
    // The consumer's Layout wraps it: the playground's site header is there.
    expect(html).toContain('AstroBlocks Playground');
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['set-cookie'] ?? '').not.toContain('astroblocks-locale');
    expect(readPagesStore()).toBe(before);
  });

  test('renders an unknown block type as a fallback instead of failing', async ({ request }) => {
    const token = await getToken(request);
    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: {
        kind: 'page',
        locale: 'es',
        page: { blocks: [{ type: 'NotRegistered', props: {} }] },
      },
    });

    expect(response.status()).toBe(200);
    expect(await response.text()).toContain('NotRegistered');
  });
});
